import { redirect } from "next/navigation";

// The single "BELL Pass" was replaced by the four $BELL holding tiers. Keep old links working.
export default function BellPassRedirect() {
  redirect("/docs/tokenomics#tiers");
}
