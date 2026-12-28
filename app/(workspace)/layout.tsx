import { WritingOSProvider } from "@/app/lib/writing-os/context";
import { Workspace } from "@/app/components/shell/Workspace";
import { FileDropGuard } from "@/app/components/shared/FileDropGuard";

export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  return (
    <WritingOSProvider>
      <FileDropGuard />
      <Workspace>
        <div className="w-full h-dvh bg-[var(--surface-app)] overflow-hidden font-sans">{children}</div>
      </Workspace>
    </WritingOSProvider>
  );
}
