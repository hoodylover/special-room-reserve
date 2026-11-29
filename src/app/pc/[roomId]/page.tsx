import { notFound } from "next/navigation";
import { getStore } from "@/lib/store";
import { PcCheck } from "./PcCheck";

export const dynamic = "force-dynamic";

export default async function PcRoomPage({
  params,
  searchParams,
}: {
  params: Promise<{ roomId: string }>;
  searchParams: Promise<{ key?: string; wait?: string }>;
}) {
  const { roomId } = await params;
  const sp = await searchParams;
  const id = Number(roomId);
  const room = Number.isInteger(id) ? (await getStore().listRooms()).find((r) => r.id === id) : undefined;
  if (!room) notFound();
  const wait = Math.min(Math.max(Number(sp.wait) || 5, 1), 30);
  return <PcCheck roomId={room.id} roomName={room.name} pcKey={sp.key ?? ""} waitMinutes={wait} />;
}
