"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";

export default function CheckInRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/my-booking");
  }, [router]);

  return (
    <div className="min-h-screen flex items-center justify-center p-6">
      <div className="fibo-glass-card rounded-2xl px-5 py-4 flex items-center gap-3 text-xs font-bold text-slate-600">
        <Loader2 className="w-4 h-4 text-orange-500 animate-spin" />
        <span>ระบบเปลี่ยนเป็นการอนุมัติโดยแอดมินแล้ว กำลังพาไปยังหน้ารายการจอง...</span>
      </div>
    </div>
  );
}
