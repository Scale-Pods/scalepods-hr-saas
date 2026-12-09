import Script from "next/script";
import { RecruiterClientShell } from "@/components/shared/RecruiterClientShell";

export default function RecruiterLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="afterInteractive" />
      <RecruiterClientShell>{children}</RecruiterClientShell>
    </>
  );
}
