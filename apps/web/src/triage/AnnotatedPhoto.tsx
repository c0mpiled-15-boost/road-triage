import type { ReferencePhoto } from "@road-triage/domain";

/** An RDD2022 photo with its annotated damage boxes drawn over it. */
export function AnnotatedPhoto({ photo, alt }: { photo: ReferencePhoto; alt: string }) {
  return (
    <div className="trace-photo">
      <img loading="lazy" width={photo.width} height={photo.height} src={photo.dataUri} alt={alt} />
      {photo.boxes.map((b) => (
        <i
          key={`${b.xmin}-${b.ymin}`}
          style={{
            left: `${(100 * b.xmin) / photo.width}%`,
            top: `${(100 * b.ymin) / photo.height}%`,
            width: `${(100 * (b.xmax - b.xmin)) / photo.width}%`,
            height: `${(100 * (b.ymax - b.ymin)) / photo.height}%`,
          }}
        />
      ))}
    </div>
  );
}
