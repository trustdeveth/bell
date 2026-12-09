import type { Metadata } from "next";
import BoardView from "@/components/app/one/BoardView";

export const metadata: Metadata = { title: "Board" };

export default function Page() {
  return <BoardView />;
}
