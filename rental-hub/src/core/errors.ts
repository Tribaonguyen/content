export class ForbiddenError extends Error {
  constructor(message = "Bạn không có quyền thực hiện thao tác này.") {
    super(message);
    this.name = "ForbiddenError";
  }
}

export class NotFoundError extends Error {
  constructor(message = "Không tìm thấy dữ liệu.") {
    super(message);
    this.name = "NotFoundError";
  }
}

/** Lỗi nghiệp vụ hiển thị được cho người dùng (vd: "Phòng đang có hợp đồng hiệu lực"). */
export class BusinessError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BusinessError";
  }
}
