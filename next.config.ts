import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 시간표 엑셀 파일을 올릴 수 있게 (기본 1MB)
  experimental: { serverActions: { bodySizeLimit: "5mb" } },
  serverExternalPackages: ["exceljs"],
};

export default nextConfig;
