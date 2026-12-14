import PrivateWorkspace from "@/components/PrivateWorkspace";
import "./private.css";

export const metadata = { robots: { index: false, follow: false } };

export default function PrivatePage() {
  return <PrivateWorkspace />;
}
