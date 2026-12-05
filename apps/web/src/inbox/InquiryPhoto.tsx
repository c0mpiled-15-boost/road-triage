export function InquiryPhoto({ id, thumbnail = false }: { id: number; thumbnail?: boolean }) {
  return (
    <img
      src={`/api/inquiry-photos/${id}`}
      className={thumbnail ? "inquiry-thumbnail" : "inquiry-photo"}
      alt={thumbnail ? "" : "Road photo submitted by the resident"}
      loading={thumbnail ? "lazy" : undefined}
      decoding="async"
    />
  );
}
