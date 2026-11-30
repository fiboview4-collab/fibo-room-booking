"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { supabase } from "@/lib/supabase";
import {
  Building2,
  Calendar,
  BookOpen,
  Monitor,
  QrCode,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";

const SITE_URL = "https://fibo-room-booking.vercel.app";

export default function UserNav() {
  const pathname = usePathname();
  const [isAdmin, setIsAdmin] = useState(false);
  const [pendingBatchCount, setPendingBatchCount] = useState(0);

  const loadRoleAndPending = async () => {
    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!session?.user) return;

    const email = session.user.email || "";

    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", session.user.id)
      .single();

    const admin =
      email === "admin@fibo.kmutt.ac.th" ||
      profile?.role === "admin" ||
      session.user.user_metadata?.role === "admin";

    setIsAdmin(admin);

    if (admin) {
      const { data: pendingRows } = await supabase
        .from("bookings")
        .select("id, batch_id")
        .eq("status", "pending");

      if (pendingRows) {
        const distinctBatches = new Set(
          pendingRows.map((r: any) => r.batch_id || r.id)
        );
        setPendingBatchCount(distinctBatches.size);
      }
    } else {
      setPendingBatchCount(0);
    }
  };

  useEffect(() => {
    loadRoleAndPending();
  }, [pathname]);

  useEffect(() => {
    const channel = supabase
      .channel("usernav-pending-badge")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "bookings" },
        () => loadRoleAndPending()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const navItems = [
    { href: "/", label: "Home", icon: Building2 },
    { href: "/schedule", label: "Schedule", icon: Calendar, badge: "LIVE" },
    {
      href: "/my-booking",
      label: isAdmin ? "อนุมัติ / การจองทั้งหมด" : "My Booking",
      icon: BookOpen,
      pendingCount: isAdmin ? pendingBatchCount : 0,
    },
  ];

  return (
    <aside className="w-64 bg-[#0F172A] text-white flex-col justify-between hidden lg:flex shrink-0 h-screen sticky top-0 overflow-y-auto z-30">
      <div className="p-6 space-y-8">
        {/* Logo FIBO แบบไม่มีกรอบขาวหนา */}
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 flex items-center justify-center shrink-0">
            <Image
              src="/logo.svg"
              alt="FIBO Logo"
              width={40}
              height={40}
              className="w-full h-full object-contain rounded-xl"
              priority
            />
          </div>
          <div>
            <h1 className="font-black text-sm tracking-wide">FIBO SMART SPACE</h1>
            <p className="text-[11px] text-slate-400">Room Reservation System</p>
          </div>
        </div>

        {/* Navigation Links */}
        <nav className="space-y-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = pathname === item.href;

            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center justify-between px-4 py-3 rounded-2xl font-bold text-xs transition-all ${
                  isActive
                    ? "bg-[#EA580C] text-white shadow-md shadow-orange-600/20"
                    : "text-slate-300 hover:bg-white/5"
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.pendingCount && item.pendingCount > 0 ? (
                  <span
                    className={`text-[10px] px-2 py-0.5 rounded-full font-black ${
                      isActive
                        ? "bg-white text-[#EA580C]"
                        : "bg-amber-500 text-slate-950"
                    }`}
                  >
                    {item.pendingCount}
                  </span>
                ) : item.badge ? (
                  <span className="text-[9px] bg-orange-500/20 text-orange-400 px-2 py-0.5 rounded-full font-black">
                    {item.badge}
                  </span>
                ) : null}
              </Link>
            );
          })}

          {/* Admin Controls */}
          {isAdmin && (
            <div className="pt-4 mt-4 border-t border-slate-800 space-y-1.5">
              <span className="px-4 text-[10px] font-bold uppercase tracking-wider text-orange-400">
                Admin Controls
              </span>
              <Link
                href="/kiosk"
                className={`flex items-center gap-3 px-4 py-3 rounded-2xl font-bold text-xs transition-colors ${
                  pathname === "/kiosk"
                    ? "bg-orange-600 text-white"
                    : "text-orange-300 hover:bg-orange-500/10"
                }`}
              >
                <Monitor className="w-4 h-4 shrink-0" /> จอสถานะหน้าห้อง (Kiosk)
              </Link>
            </div>
          )}
        </nav>

        {/* QR Code สำหรับเข้าสู่เว็บไซต์ (แสดงเฉพาะหน้าหลัก) */}
        {pathname === "/" && (
          <div className="pt-4 border-t border-slate-800">
            <div className="rounded-2xl bg-slate-900/70 border border-slate-800 p-4 flex flex-col items-center text-center gap-2.5">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-200">
                <QrCode className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                <span>สแกนเข้าสู่เว็บไซต์</span>
              </div>
              <div className="bg-white p-2.5 rounded-xl shadow-inner">
                <QRCodeSVG
                  value={SITE_URL}
                  size={120}
                  level="M"
                  fgColor="#0F172A"
                  bgColor="#FFFFFF"
                />
              </div>
              <p className="text-[10px] text-slate-400 break-all leading-tight">
                {SITE_URL.replace(/^https?:\/\//, "")}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="p-6 border-t border-slate-800 text-[11px] text-slate-400">
        <p className="font-bold text-slate-200">FIBO KMUTT</p>
        <p>สถาบันวิทยาการหุ่นยนต์ภาคสนาม</p>
      </div>
    </aside>
  );
}
