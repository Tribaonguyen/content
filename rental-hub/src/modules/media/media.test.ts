import { beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { setupTestDb, userByEmail, DEMO } from "@/test/db";
import { attachments, auditLogs, buildings, rooms, users } from "@/db/schema/core";
import { shareCollections, shareItems } from "@/db/schema/sales";
import { BusinessError, ForbiddenError, NotFoundError } from "@/core/errors";
import type { SessionUser } from "@/core/auth/session";
import { attachmentResponse, saveAttachment } from "@/core/storage";
import {
  deletePhoto, importFromDrive, listEntityPhotos, resolvePublicPhoto, setCoverPhoto, syncFromDrive, uploadPhotos,
} from "./service";
import { coverPhotos, listPhotos } from "./public-api";
import { GET as publicPhotoGET } from "@/app/s/[token]/photo/[id]/route";
import type { FetchLike } from "./drive";
import { roomSchema } from "@/modules/properties/schemas";
import { updateRoomService } from "@/modules/properties/service";
import { roomFormValues } from "@/modules/properties/form-values";

type DB = Awaited<ReturnType<typeof setupTestDb>>;

const jpg = (bytes = 64, name = "phong.jpg") => {
  const a = new Uint8Array(bytes);
  a.set([0xff, 0xd8, 0xff, 0xe0]);
  for (let i = 4; i < bytes; i++) a[i] = i % 251;
  return new File([a], name, { type: "image/jpeg" });
};

const FOLDER = "1FolderFolderFolderFolderFolder01";
const folderHtml = (ids: string[]) =>
  `<html><body><div class="flip-view-list">${ids.map((id, i) =>
    `<div class="flip-entry" id="entry-${id}"><div class="flip-entry-info"><a href="#"><div class="flip-entry-title">${id.endsWith("pdf") ? "x.pdf" : `anh-${i}.jpg`}</div></a></div></div>`,
  ).join("")}</div></body></html>`;
const htmlFetch = (html: string, status = 200): FetchLike => async () => new Response(html, { status, headers: { "content-type": "text/html" } });

describe("Module Ảnh — lưu trữ, phân quyền, Drive, link công khai", () => {
  let db: DB;
  let bid: Record<string, string>;
  let roomOf: (b: string, code?: string) => { id: string; buildingId: string };
  let managerAP: SessionUser, managerBM: SessionUser, sales: SessionUser, ownerBM: SessionUser, admin: SessionUser;

  beforeAll(async () => {
    delete process.env.BLOB_READ_WRITE_TOKEN;
    db = await setupTestDb();
    bid = Object.fromEntries((await db.select().from(buildings)).map((b) => [b.code, b.id]));
    const all = await db.select({ id: rooms.id, buildingId: rooms.buildingId, code: rooms.code }).from(rooms);
    roomOf = (b, code) => all.find((r) => r.buildingId === bid[b] && (!code || r.code === code))!;
    [managerAP, managerBM, sales, ownerBM, admin] = await Promise.all([
      userByEmail(DEMO.managerAP), userByEmail(DEMO.managerBM), userByEmail(DEMO.sales), userByEmail(DEMO.ownerBM), userByEmail(DEMO.admin),
    ]);
  }, 120_000);

  it("lưu ảnh vào CSDL (storage=db) và đọc lại qua attachmentResponse (ETag, 304)", async () => {
    const room = roomOf("GV01");
    const file = jpg(200);
    expect(await uploadPhotos(managerAP, "room", room.id, [file])).toBe(1);
    const { photos } = await listEntityPhotos(managerAP, "room", room.id);
    expect(photos).toHaveLength(1);
    expect(photos[0].url).toBe(`/api/files/${photos[0].id}`);
    const [row] = await db.select().from(attachments).where(eq(attachments.id, photos[0].id));
    expect(row).toMatchObject({ storage: "db", entityType: "room", entityId: room.id, buildingId: room.buildingId, sizeBytes: 200, storagePath: null });
    expect(new Uint8Array(row.data!)).toEqual(new Uint8Array(await file.arrayBuffer()));

    const res = await attachmentResponse(row, new Request("http://x/api/files/" + row.id));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/jpeg");
    expect(res.headers.get("cache-control")).toMatch(/private, max-age=\d{6,}/);
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(new Uint8Array(await file.arrayBuffer()));
    const etag = res.headers.get("etag")!;
    const res304 = await attachmentResponse(row, new Request("http://x", { headers: { "if-none-match": etag } }));
    expect(res304.status).toBe(304);

    const audit = await db.select().from(auditLogs).where(and(eq(auditLogs.action, "photo.add"), eq(auditLogs.entityId, room.id)));
    expect(audit).toHaveLength(1);
  });

  it("saveAttachment (API cũ cho nhật ký) vẫn chạy, mặc định lưu db; ảnh > 1.5MB bị chặn", async () => {
    const room = roomOf("GV01");
    const row = await saveAttachment({ file: jpg(50), entityType: "logbook_entry", entityId: room.id, buildingId: room.buildingId, userId: managerAP.id });
    expect(row.storage).toBe("db");
    expect(row).not.toHaveProperty("data");
    await expect(uploadPhotos(managerAP, "room", room.id, [jpg(1.6 * 1024 * 1024)])).rejects.toBeInstanceOf(BusinessError);
    await expect(uploadPhotos(managerAP, "room", room.id, [new File(["%PDF"], "a.pdf", { type: "application/pdf" })])).rejects.toBeInstanceOf(BusinessError);
    // Ảnh nhật ký không thể bị xóa/đặt bìa qua module ảnh
    await expect(deletePhoto(admin, row.id)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("phân quyền: managerBM không thêm vào phòng An Phát, sales chỉ xem, owner thêm được ảnh phòng Bình Minh", async () => {
    const ap = roomOf("GV01");
    const bm = roomOf("TD01");
    await expect(uploadPhotos(managerBM, "room", ap.id, [jpg()])).rejects.toBeInstanceOf(ForbiddenError);
    await expect(listEntityPhotos(managerBM, "room", ap.id)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(uploadPhotos(sales, "room", bm.id, [jpg()])).rejects.toBeInstanceOf(ForbiddenError);
    await expect(importFromDrive(sales, "room", bm.id, `https://drive.google.com/drive/folders/${FOLDER}`, { fetch: htmlFetch(folderHtml([])), apiKey: null }))
      .rejects.toBeInstanceOf(ForbiddenError);

    expect(await uploadPhotos(ownerBM, "room", bm.id, [jpg(), jpg()])).toBe(2);
    // Chủ nhà không có building.manage → không thêm ảnh tòa, nhưng xem được
    await expect(uploadPhotos(ownerBM, "building", bid.TD01, [jpg()])).rejects.toBeInstanceOf(ForbiddenError);
    expect((await listEntityPhotos(ownerBM, "building", bid.TD01)).photos).toEqual([]);
    // Chủ nhà Bình Minh không đụng được phòng An Phát
    await expect(uploadPhotos(ownerBM, "room", ap.id, [jpg()])).rejects.toBeInstanceOf(ForbiddenError);
    // Id lạ
    await expect(uploadPhotos(admin, "room", "00000000-0000-0000-0000-000000000000", [jpg()])).rejects.toBeInstanceOf(NotFoundError);
    await expect(uploadPhotos(admin, "room", "abc", [jpg()])).rejects.toBeInstanceOf(NotFoundError);

    // managerBM xóa ảnh phòng An Phát → bị chặn
    const { photos } = await listEntityPhotos(managerAP, "room", ap.id);
    await expect(deletePhoto(managerBM, photos[0].id)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(setCoverPhoto(managerBM, photos[0].id)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("ảnh bìa, xóa ảnh (ghi audit photo.delete), coverPhotos/listPhotos", async () => {
    const room = roomOf("BT01");
    await uploadPhotos(managerAP, "room", room.id, [jpg(10, "a.jpg"), jpg(11, "b.jpg"), jpg(12, "c.jpg")]);
    let { photos } = await listEntityPhotos(managerAP, "room", room.id);
    expect(photos.map((p) => p.fileName)).toEqual(["a.jpg", "b.jpg", "c.jpg"]);
    await setCoverPhoto(managerAP, photos[2].id);
    ({ photos } = await listEntityPhotos(managerAP, "room", room.id));
    expect(photos.map((p) => p.fileName)).toEqual(["c.jpg", "a.jpg", "b.jpg"]);

    const covers = await coverPhotos("room", [room.id, roomOf("GV01").id, roomOf("TD01").id]);
    expect(covers.get(room.id)).toBe(`/api/files/${photos[0].id}`);
    expect(covers.size).toBe(3);
    expect((await listPhotos("room", room.id)).map((p) => p.id)).toEqual(photos.map((p) => p.id));

    await deletePhoto(managerAP, photos[0].id);
    expect(await db.select().from(attachments).where(eq(attachments.id, photos[0].id))).toHaveLength(0);
    const [a] = await db.select().from(auditLogs).where(and(eq(auditLogs.action, "photo.delete"), eq(auditLogs.entityId, room.id)));
    expect(a.data).toMatchObject({ attachmentId: photos[0].id, fileName: "c.jpg" });
    expect((await coverPhotos("room", [room.id])).get(room.id)).toBe(`/api/files/${photos[1].id}`);
  });

  it("nhập ảnh từ thư mục Drive (HTML công khai): lưu storage=drive, link thư mục, bỏ trùng, đồng bộ lại", async () => {
    const room = roomOf("GV01", undefined);
    const ids = ["1img000000000000000000000001", "1img000000000000000000000002", "1doc0000000000000000000000pdf", "1img000000000000000000000003"];
    const calls: string[] = [];
    const fetch1: FetchLike = async (url) => { calls.push(url); return new Response(folderHtml(ids)); };
    const r = await importFromDrive(managerAP, "room", room.id, `https://drive.google.com/drive/u/0/folders/${FOLDER}?usp=sharing`, { fetch: fetch1, apiKey: null });
    expect(calls[0]).toBe(`https://drive.google.com/embeddedfolderview?id=${FOLDER}`);
    expect(r).toMatchObject({ added: 3, folderSaved: true });
    const [rr] = await db.select({ u: rooms.photoFolderUrl }).from(rooms).where(eq(rooms.id, room.id));
    expect(rr.u).toBe(`https://drive.google.com/drive/folders/${FOLDER}`);
    const drive = await db.select().from(attachments).where(and(eq(attachments.entityId, room.id), eq(attachments.storage, "drive")));
    expect(drive).toHaveLength(3);
    expect(drive[0]).toMatchObject({ mimeType: "image/jpeg", sizeBytes: 0, externalUrl: `https://lh3.googleusercontent.com/d/${drive[0].driveFileId}=w1600` });
    const { photos } = await listEntityPhotos(managerAP, "room", room.id);
    const dp = photos.find((p) => p.storage === "drive")!;
    expect(dp.thumbUrl).toMatch(/=w400$/);

    // Đồng bộ lại: thêm ảnh mới, không xóa/trùng ảnh cũ
    const s = await syncFromDrive(managerAP, "room", room.id, { fetch: htmlFetch(folderHtml([...ids, "1img000000000000000000000004"])), apiKey: null });
    expect(s.added).toBe(1);
    expect(await db.select().from(attachments).where(and(eq(attachments.entityId, room.id), eq(attachments.storage, "drive")))).toHaveLength(4);

    // Link từng file ảnh
    const f = await importFromDrive(managerAP, "room", room.id, "https://drive.google.com/file/d/1single00000000000000000001/view?usp=sharing", { fetch: htmlFetch(""), apiKey: null });
    expect(f).toMatchObject({ added: 1, folderSaved: false });
  });

  it("Drive API v3 khi có GOOGLE_API_KEY", async () => {
    const b = bid.GV01;
    let seen = "";
    const fetchApi: FetchLike = async (url) => {
      seen = url;
      return Response.json({ files: [{ id: "1api00000000000000000000001", name: "mat-tien.png", mimeType: "image/png" }] });
    };
    const r = await importFromDrive(managerAP, "building", b, `https://drive.google.com/drive/folders/${FOLDER}`, { fetch: fetchApi, apiKey: "test-key" });
    expect(r.added).toBe(1);
    const u = new URL(seen);
    expect(u.origin + u.pathname).toBe("https://www.googleapis.com/drive/v3/files");
    expect(u.searchParams.get("q")).toBe(`'${FOLDER}' in parents and mimeType contains 'image/' and trashed=false`);
    expect(u.searchParams.get("pageSize")).toBe("200");
    const [row] = await db.select().from(attachments).where(eq(attachments.driveFileId, "1api00000000000000000000001"));
    expect(row).toMatchObject({ entityType: "building", mimeType: "image/png", buildingId: b });
  });

  it("lỗi Drive báo tiếng Việt: chưa chia sẻ / không có ảnh / mạng / link sai", async () => {
    const room = roomOf("BT01");
    const link = `https://drive.google.com/drive/folders/${FOLDER}`;
    await expect(importFromDrive(managerAP, "room", room.id, link, { fetch: htmlFetch("<html><title>Sign in - Google Accounts</title></html>"), apiKey: null }))
      .rejects.toThrow(/chưa được chia sẻ công khai/);
    await expect(importFromDrive(managerAP, "room", room.id, link, { fetch: htmlFetch("", 404), apiKey: null }))
      .rejects.toThrow(/chưa được chia sẻ công khai/);
    await expect(importFromDrive(managerAP, "room", room.id, link, { fetch: htmlFetch(folderHtml(["1doc0000000000000000000000pdf"])), apiKey: null }))
      .rejects.toThrow(/Không tìm thấy ảnh/);
    await expect(importFromDrive(managerAP, "room", room.id, link, { fetch: async () => { throw new TypeError("fetch failed"); }, apiKey: null }))
      .rejects.toThrow(/Không kết nối được Google Drive/);
    await expect(importFromDrive(managerAP, "room", room.id, "https://example.com/abc", { apiKey: null })).rejects.toThrow(/không phải link Google Drive/);
    await expect(syncFromDrive(managerAP, "room", roomOf("TD01").id, { apiKey: null })).rejects.toBeInstanceOf(ForbiddenError);
  });

  describe("ảnh qua link công khai /s/[token]/photo/[id]", () => {
    const TOKEN = "tok_" + "A".repeat(40);
    const EXPIRED = "tok_" + "B".repeat(40);
    let inRoom: string, otherRoom: string, buildingPhoto: string, logbookPhoto: string, drivePhoto: string;

    beforeAll(async () => {
      const shared = roomOf("TD01");
      const other = (await db.select().from(rooms).where(eq(rooms.buildingId, bid.TD01))).find((r) => r.id !== shared.id)!;
      inRoom = (await saveAttachment({ file: jpg(30), entityType: "room", entityId: shared.id, buildingId: bid.TD01, userId: admin.id })).id;
      otherRoom = (await saveAttachment({ file: jpg(31), entityType: "room", entityId: other.id, buildingId: bid.TD01, userId: admin.id })).id;
      buildingPhoto = (await saveAttachment({ file: jpg(32), entityType: "building", entityId: bid.TD01, buildingId: bid.TD01, userId: admin.id })).id;
      logbookPhoto = (await saveAttachment({ file: jpg(33), entityType: "logbook_entry", entityId: shared.id, buildingId: bid.TD01, userId: admin.id })).id;
      await importFromDrive(admin, "room", shared.id, "https://drive.google.com/open?id=1pub00000000000000000000001", { apiKey: null });
      drivePhoto = (await db.select().from(attachments).where(eq(attachments.driveFileId, "1pub00000000000000000000001")))[0].id;
      const [salesUser] = await db.select().from(users).where(eq(users.email, DEMO.sales));
      const [c] = await db.insert(shareCollections).values({ token: TOKEN, title: "Test", createdBy: salesUser.id, expiresAt: new Date(Date.now() + 86_400_000) }).returning();
      await db.insert(shareItems).values({ collectionId: c.id, itemType: "room", roomId: shared.id });
      const [e] = await db.insert(shareCollections).values({ token: EXPIRED, title: "Hết hạn", createdBy: salesUser.id, expiresAt: new Date(Date.now() - 1000) }).returning();
      await db.insert(shareItems).values({ collectionId: e.id, itemType: "room", roomId: shared.id });
    });

    it("resolvePublicPhoto chỉ trả ảnh thuộc phòng/tòa trong bộ sưu tập còn hạn", async () => {
      expect((await resolvePublicPhoto(TOKEN, inRoom))?.id).toBe(inRoom);
      expect((await resolvePublicPhoto(TOKEN, buildingPhoto))?.id).toBe(buildingPhoto);
      expect(await resolvePublicPhoto(TOKEN, otherRoom)).toBeNull();
      expect(await resolvePublicPhoto(TOKEN, logbookPhoto)).toBeNull();
      expect(await resolvePublicPhoto(EXPIRED, inRoom)).toBeNull();
      expect(await resolvePublicPhoto("ngan", inRoom)).toBeNull();
      expect(await resolvePublicPhoto("tok_" + "C".repeat(40), inRoom)).toBeNull();
      expect(await resolvePublicPhoto(TOKEN, "khong-phai-uuid")).toBeNull();
      expect(await resolvePublicPhoto(TOKEN, inRoom, new Date(Date.now() + 2 * 86_400_000))).toBeNull();
    });

    it("route GET: 200 bytes / 302 Drive / 404 ngoài bộ sưu tập", async () => {
      const call = (token: string, id: string) =>
        publicPhotoGET(new Request(`http://x/s/${token}/photo/${id}`), { params: Promise.resolve({ token, id }) });
      const ok = await call(TOKEN, inRoom);
      expect(ok.status).toBe(200);
      expect(ok.headers.get("content-type")).toBe("image/jpeg");
      expect((await ok.arrayBuffer()).byteLength).toBe(30);
      const redirect = await call(TOKEN, drivePhoto);
      expect(redirect.status).toBe(302);
      expect(redirect.headers.get("location")).toBe("https://lh3.googleusercontent.com/d/1pub00000000000000000000001=w1600");
      for (const [t, id] of [[TOKEN, otherRoom], [TOKEN, logbookPhoto], [EXPIRED, inRoom], ["x", inRoom]]) {
        const r = await call(t, id);
        expect(r.status).toBe(404);
        expect(await r.text()).toBe("Not found");
      }
    });
  });

  it("form sửa phòng: ô link thư mục Drive (chuẩn hóa, xóa trắng, không gửi = giữ nguyên)", async () => {
    const [r] = await db.select().from(rooms).where(eq(rooms.buildingId, bid.BT01)).limit(1);
    const base = { ...roomFormValues(r), features: {} };
    const link = `https://drive.google.com/drive/u/0/folders/${FOLDER}?usp=sharing`;
    expect(() => roomSchema.parse({ ...base, hasPhotoFolderUrl: "1", photoFolderUrl: "https://drive.google.com/file/d/1abcdefghijklmnop/view" })).toThrow();
    await updateRoomService(managerAP, r.id, roomSchema.parse({ ...base, hasPhotoFolderUrl: "1", photoFolderUrl: link }));
    const get = async () => (await db.select({ u: rooms.photoFolderUrl }).from(rooms).where(eq(rooms.id, r.id)))[0].u;
    expect(await get()).toBe(`https://drive.google.com/drive/folders/${FOLDER}`);
    await updateRoomService(managerAP, r.id, roomSchema.parse({ ...base, note: "đổi ghi chú", photoFolderUrl: undefined }));
    expect(await get()).toBe(`https://drive.google.com/drive/folders/${FOLDER}`);
    await updateRoomService(managerAP, r.id, roomSchema.parse({ ...base, hasPhotoFolderUrl: "1", photoFolderUrl: undefined }));
    expect(await get()).toBeNull();
  });
});
