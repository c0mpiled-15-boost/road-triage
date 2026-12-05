import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/inquiry-photos/$id")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const id = Number(params.id);
        if (!Number.isSafeInteger(id) || id < 1) {
          return new Response(null, { status: 404 });
        }
        const { serveInquiryPhoto } = await import("../../../inbox/photos.server.ts");
        return serveInquiryPhoto(id);
      },
    },
  },
});
