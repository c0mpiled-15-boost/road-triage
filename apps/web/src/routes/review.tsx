import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/review")({ component: Review });

function Review() {
  return (
    <section>
      <header className="desk-head">
        <div>
          <h2>改善案レビュー</h2>
          <span>採否待ち 0</span>
        </div>
      </header>
      <div className="desk-list">
        <p className="empty-note">
          採否を待つ改善案はありません。ファクトリーが検証に通した改善案は、ここに届きます。
        </p>
      </div>
    </section>
  );
}
