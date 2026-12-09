import type { Metadata } from "next";
import Shell from "@/components/app/shell/Shell";
import { BoardProvider } from "@/components/app/shell/BoardContext";
import WalletModal from "@/components/app/wallet/WalletModal";
import { SkyProvider, SkyScript } from "@/components/sky/SkyProvider";
import { BRAND } from "@/lib/brand";
import { WalletProvider } from "@/lib/wallet";
import "@/styles/sky.css";
import "@/styles/app.css";

export const metadata: Metadata = {
  title: { default: `Board · ${BRAND.project}`, template: `%s · ${BRAND.project}` },
  description: BRAND.sub,
};

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SkyScript />
      <SkyProvider>
        <WalletProvider>
          <BoardProvider>
            <Shell>{children}</Shell>
          </BoardProvider>
          <WalletModal />
        </WalletProvider>
      </SkyProvider>
    </>
  );
}
