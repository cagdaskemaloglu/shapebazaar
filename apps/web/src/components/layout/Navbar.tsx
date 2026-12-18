"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState, useRef } from "react";
import {
  Sun, Moon, Globe, Menu, X, User,
  ShoppingBag, Box, Wallet, Settings, LogOut, LayoutDashboard, Printer
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { User as SupabaseUser } from "@supabase/supabase-js";
import { CartButton } from "@/components/cart/CartButton";
import { useCartStore } from "@/lib/cart";

interface NavbarProps {
  user?: { email: string; full_name?: string } | null;
}

export function Navbar({ user: initialUser }: NavbarProps) {
  const t     = useTranslations("nav");
  const tDash = useTranslations("dashboard");
  const pathname = usePathname();
  const router   = useRouter();

  const locale      = pathname.split("/")[1] || "tr";
  const otherLocale = locale === "tr" ? "en" : "tr";

  const [isDark,       setIsDark]       = useState(false);
  const [scrolled,     setScrolled]     = useState(false);
  const [mobileOpen,   setMobileOpen]   = useState(false);
  const [user,         setUser]         = useState<SupabaseUser | null>(null);
  const [authReady,    setAuthReady]    = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [isPartner,    setIsPartner]    = useState(false);

  const dropdownRef = useRef<HTMLDivElement>(null);

  async function loadPartnerStatus(userId: string) {
    const supabase = createClient();
    const { data } = await supabase
      .from("profiles")
      .select("is_partner_approved")
      .eq("id", userId)
      .single();
    setIsPartner(data?.is_partner_approved === true);
  }

  useEffect(() => {
    setIsDark(document.documentElement.classList.contains("dark"));
    const onScroll = () => setScrolled(window.scrollY > 8);
    window.addEventListener("scroll", onScroll);

    const supabase = createClient();
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null);
      setAuthReady(true);
      if (session?.user) loadPartnerStatus(session.user.id);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      setAuthReady(true);
      if (session?.user) loadPartnerStatus(session.user.id);
      else setIsPartner(false);
    });

    return () => {
      window.removeEventListener("scroll", onScroll);
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  function toggleTheme() {
    const dark = document.documentElement.classList.toggle("dark");
    setIsDark(dark);
    localStorage.setItem("theme", dark ? "dark" : "light");
  }

  function switchLocale() {
    const segments = pathname.split("/");
    segments[1]    = otherLocale;
    router.push(segments.join("/"));
  }

  async function handleSignOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    useCartStore.getState().clearCart(); // farklı bir kullanıcı aynı tarayıcıda başkasının sepetini görmesin
    setDropdownOpen(false);
    setIsPartner(false);
    router.push(`/${locale}`);
  }

  const partnerLabel = isPartner
    ? (locale === "tr" ? "Sipariş Paneli" : "Order Panel")
    : t("becomePartner");

  const links = [
    { href: `/${locale}/catalog`,        label: t("models")      },
    { href: `/${locale}/how-it-works`,   label: t("howItWorks")  },
    { href: `/${locale}/become-partner`, label: partnerLabel,     partner: isPartner },
    { href: `/${locale}/designers`,      label: t("designers")   },
  ];

  const menuItems = [
    { href: `/${locale}/dashboard`,              icon: LayoutDashboard, label: tDash("overview")  },
    { href: `/${locale}/dashboard?tab=orders`,   icon: ShoppingBag,     label: tDash("orders")    },
    { href: `/${locale}/dashboard?tab=uploads`,  icon: Box,             label: tDash("myModels")  },
    { href: `/${locale}/dashboard?tab=wallet`,   icon: Wallet,          label: tDash("wallet")    },
    { href: `/${locale}/dashboard?tab=settings`, icon: Settings,        label: tDash("settings")  },
    ...(isPartner ? [{
      href:  `/${locale}/become-partner`,
      icon:  Printer,
      label: locale === "tr" ? "Sipariş Paneli" : "Order Panel",
    }] : []),
  ];

  const isLoggedIn = authReady && !!user;

  return (
    <>
      <header className={`sticky top-0 z-50 w-full transition-all duration-200 ${
        scrolled
          ? "bg-[var(--bg-primary)]/90 backdrop-blur-md border-b border-[var(--border)]"
          : "bg-[var(--bg-primary)] border-b border-[var(--border)]"
      }`}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">

          <Link href={`/${locale}`} className="flex items-center gap-2 shrink-0">
            <img
              src="/logo.png"
              alt="ShapeBazaar"
              className="w-7 h-7 object-contain"
            />
            <span className="text-lg font-semibold tracking-tight">
              <span className="text-[#FF6B35]">Shape</span>
              <span className="text-[var(--text-primary)]">Bazaar</span>
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-1">
            {links.map((link) => (
              <Link key={link.href} href={link.href}
                className={`text-sm px-3 py-1.5 rounded-lg transition-colors ${
                  ("partner" in link && link.partner)
                    ? "text-[#10B981] hover:bg-[rgba(16,185,129,0.08)] font-medium"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)]"
                }`}>
                {link.label}
              </Link>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <button onClick={switchLocale}
              className="hidden sm:flex items-center gap-1 text-xs text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] border border-[var(--border)] rounded-full px-2.5 py-1 transition-colors">
              <Globe size={12} /> {otherLocale.toUpperCase()}
            </button>

            <button onClick={toggleTheme}
              className="w-8 h-8 flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] transition-colors"
              aria-label="Toggle theme">
              {isDark ? <Sun size={16} /> : <Moon size={16} />}
            </button>

            <CartButton />

            {!authReady ? (
              <div className="w-8 h-8 rounded-full bg-[var(--bg-tertiary)] animate-pulse" />
            ) : isLoggedIn ? (
              <div className="relative" ref={dropdownRef}>
                <button
                  onClick={() => setDropdownOpen((v) => !v)}
                  className="w-8 h-8 flex items-center justify-center rounded-full bg-[rgba(255,107,53,0.12)] text-[#FF6B35] transition-colors hover:bg-[rgba(255,107,53,0.2)]"
                  aria-label={t("profileMenu")}
                >
                  <User size={14} />
                </button>

                {dropdownOpen && (
                  <div className="absolute right-0 top-10 w-56 bg-[var(--bg-primary)] border border-[var(--border)] rounded-2xl shadow-lg overflow-hidden z-50">
                    <div className="px-4 py-3 border-b border-[var(--border)]">
                      <div className="text-xs font-medium text-[var(--text-primary)] truncate">{user.email}</div>
                      {isPartner && (
                        <div className="text-[10px] text-[#10B981] mt-0.5 flex items-center gap-1">
                          <Printer size={10} /> {locale === "tr" ? "Onaylı Yazıcı Ortağı" : "Approved Print Partner"}
                        </div>
                      )}
                    </div>

                    <div className="py-1">
                      {menuItems.map((item) => {
                        const Icon = item.icon;
                        return (
                          <Link key={item.href + item.label} href={item.href}
                            onClick={() => setDropdownOpen(false)}
                            className={`flex items-center gap-3 px-4 py-2.5 text-sm transition-colors ${
                              item.icon === Printer
                                ? "text-[#10B981] hover:bg-[rgba(16,185,129,0.08)]"
                                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)]"
                            }`}>
                            <Icon size={15} className="shrink-0 text-[var(--text-tertiary)]" />
                            {item.label}
                          </Link>
                        );
                      })}
                    </div>

                    <div className="border-t border-[var(--border)] py-1">
                      <button onClick={handleSignOut}
                        className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-red-500 hover:bg-red-50 dark:hover:bg-red-950/20 transition-colors">
                        <LogOut size={15} className="shrink-0" />
                        {tDash("signOut")}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="hidden sm:flex items-center gap-2">
                <Link href={`/${locale}/auth/login`}
                  className="text-xs px-3 py-1.5 h-8 rounded-lg border border-[var(--border)] text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] transition-colors">
                  {t("signIn")}
                </Link>
                <Link href={`/${locale}/auth/register`}
                  className="text-xs px-3 py-1.5 h-8 rounded-lg bg-[#FF6B35] text-white hover:bg-[#e85e2a] transition-colors font-medium">
                  {t("signUp")}
                </Link>
              </div>
            )}

            <button
              className="md:hidden w-8 h-8 flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)]"
              onClick={() => setMobileOpen(!mobileOpen)}>
              {mobileOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </div>
      </header>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 md:hidden pt-14">
          <div className="absolute inset-0 bg-black/20" onClick={() => setMobileOpen(false)} />
          <div className="absolute top-14 left-0 right-0 bg-[var(--bg-primary)] border-b border-[var(--border)] p-4 flex flex-col gap-2">
            {links.map((link) => (
              <Link key={link.href} href={link.href}
                className={`text-sm px-3 py-2 rounded-xl transition-colors ${
                  ("partner" in link && link.partner)
                    ? "text-[#10B981] hover:bg-[rgba(16,185,129,0.08)] font-medium"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)]"
                }`}
                onClick={() => setMobileOpen(false)}>
                {link.label}
              </Link>
            ))}

            {isLoggedIn && (
              <div className="border-t border-[var(--border)] pt-2 mt-1 flex flex-col gap-1">
                {menuItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <Link key={item.href + item.label} href={item.href}
                      onClick={() => setMobileOpen(false)}
                      className={`flex items-center gap-3 px-3 py-2 rounded-xl text-sm transition-colors ${
                        item.icon === Printer
                          ? "text-[#10B981] hover:bg-[rgba(16,185,129,0.08)]"
                          : "text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)]"
                      }`}>
                      <Icon size={15} className="text-[var(--text-tertiary)]" />
                      {item.label}
                    </Link>
                  );
                })}
                <button
                  onClick={() => { setMobileOpen(false); handleSignOut(); }}
                  className="flex items-center gap-3 px-3 py-2 rounded-xl text-sm text-red-500 hover:bg-red-50 dark:hover:bg-red-950/20 transition-colors">
                  <LogOut size={15} /> {tDash("signOut")}
                </button>
              </div>
            )}

            {!isLoggedIn && (
              <div className="border-t border-[var(--border)] pt-3 mt-1 flex gap-2">
                <Link href={`/${locale}/auth/login`}
                  className="flex-1 text-center text-sm px-4 py-2 h-9 rounded-xl border border-[var(--border)] text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] transition-colors">
                  {t("signIn")}
                </Link>
                <Link href={`/${locale}/auth/register`}
                  className="flex-1 text-center text-sm px-4 py-2 h-9 rounded-xl bg-[#FF6B35] text-white hover:bg-[#e85e2a] transition-colors font-medium">
                  {t("signUp")}
                </Link>
              </div>
            )}

            <button onClick={switchLocale}
              className="flex items-center gap-1.5 text-xs text-[var(--text-tertiary)] border border-[var(--border)] rounded-full px-3 py-1.5 w-fit">
              <Globe size={12} />
              {otherLocale === "en" ? "English" : "Türkçe"}
            </button>
          </div>
        </div>
      )}
    </>
  );
}