import type { MetadataRoute } from "next";

/** 휴대폰·PC에 앱처럼 설치할 때 쓰는 정보 (이름, 아이콘, 색) */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "특별실 현황",
    short_name: "특별실",
    description: "체육관·시청각실·컴퓨터실 등 특별실의 예약과 실제 사용 여부를 한곳에서 확인해요.",
    lang: "ko",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#eff6ff",
    theme_color: "#1d4ed8",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "지금 사용 현황", url: "/now", icons: [{ src: "/icon-192.png", sizes: "192x192" }] },
      { name: "공유 사항", url: "/board", icons: [{ src: "/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
