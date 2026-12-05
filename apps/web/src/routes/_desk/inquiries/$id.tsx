import { Link, createFileRoute } from "@tanstack/react-router";
import { InquiryPhoto } from "../../../inbox/InquiryPhoto.tsx";
import { getInquiry } from "../../../inbox/server.ts";
import { AnnotatedPhoto } from "../../../triage/AnnotatedPhoto.tsx";
import { damageName } from "../../../triage/wording.ts";

export const Route = createFileRoute("/_desk/inquiries/$id")({
  loader: ({ params }) => {
    const id = Number(params.id);
    return Number.isSafeInteger(id)
      ? getInquiry({ data: { id } })
      : { inquiry: null, hasUploadedPhoto: false, photo: null };
  },
  component: InquiryPage,
});

function InquiryPage() {
  const { inquiry, hasUploadedPhoto, photo } = Route.useLoaderData();
  const back = (
    <Link className="desk-back" to="/">
      ← 届いた連絡
    </Link>
  );
  if (inquiry === null) {
    return (
      <section>
        {back}
        <p className="empty-note">この連絡は見つかりませんでした。</p>
      </section>
    );
  }
  return (
    <section>
      {back}
      <article className="desk-letter">
        <small>
          {inquiry.receivedAt} · {inquiry.channel} · {inquiry.sender}
        </small>
        <h3>{inquiry.place}</h3>
        <blockquote>{inquiry.text}</blockquote>
        {hasUploadedPhoto ? <InquiryPhoto id={inquiry.id} /> : null}
        {photo === null ? null : (
          <details className="damage-reference" open={inquiry.referenceFile !== null}>
            <summary>同種損傷の参考画像 · {photo.damageClass}</summary>
            <figure>
              <AnnotatedPhoto photo={photo} alt={damageName[photo.damageClass]} />
              <figcaption>
                {photo.file} · {damageName[photo.damageClass]}
                <br />
                RDD2022 Japan · Arya et al. ·{" "}
                <a href="https://doi.org/10.6084/m9.figshare.21431547.v1">Dataset</a> ·{" "}
                <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>
              </figcaption>
            </figure>
          </details>
        )}
      </article>
    </section>
  );
}
