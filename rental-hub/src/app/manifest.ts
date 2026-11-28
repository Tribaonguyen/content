import type { MetadataRoute } from "next";
import { APP_NAME, APP_TAGLINE } from "@/core/config";

/** Cho phép "Thêm vào màn hình chính" — dùng như app trên điện thoại. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: APP_NAME,
    short_name: APP_NAME,
    description: APP_TAGLINE,
    start_url: "/",
    display: "standalone",
    background_color: "#f8fafc",
    theme_color: "#0d9488",
    lang: "vi",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
