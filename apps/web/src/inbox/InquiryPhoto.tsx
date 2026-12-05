export function InquiryPhoto({ id, thumbnail = false }: { id: number; thumbnail?: boolean }) {
  return (
    <img
      src={`/api/inquiry-photos/${id}`}
      className={thumbnail ? "inquiry-thumbnail" : "inquiry-photo"}
      alt={thumbnail ? "" : "住民が添付した道路の写真"}
      loading={thumbnail ? "lazy" : undefined}
      decoding="async"
    />
  );
}
