import { ButtonLink } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/Page";

export default function LogbookNotFound() {
  return (
    <Card className="mx-auto max-w-xl">
      <EmptyState
        title="Không tìm thấy nhật ký"
        description="Nhật ký, tòa nhà hoặc phòng này không tồn tại hoặc nằm ngoài phạm vi bạn được xem."
        action={<ButtonLink href="/logbook" variant="secondary">Về trang Nhật ký</ButtonLink>}
      />
    </Card>
  );
}
