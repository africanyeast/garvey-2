import type { Metadata } from "next";
import { TopBar } from "@/app/components/shell/TopBar";
import { TrashScreen } from "@/app/components/trash/TrashScreen";

export const metadata: Metadata = { title: "Trash" };

export default function TrashPage() {
  return (
    <div className="h-full flex flex-col">
      <TopBar />
      <div className="flex-1 min-h-0">
        <TrashScreen />
      </div>
    </div>
  );
}
