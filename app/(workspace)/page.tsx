import { connection } from "next/server";
import { listFolders } from "@/lib/vault/folders";
import { listProjects } from "@/lib/vault/project";
import { HomeScreen } from "@/app/components/home/HomeScreen";

export default async function HomePage() {
  // The vault is read as the page is asked for, never at build time.
  await connection();
  const [projects, folders] = await Promise.all([listProjects(), listFolders()]);
  return <HomeScreen projects={projects} folders={folders} />;
}
