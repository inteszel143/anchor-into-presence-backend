"use client";

import { usePathname } from "next/navigation";
import styles from "./AdminHeader.module.css";
import { useState, useEffect, useRef } from "react";
import SupportNotification from "./SupportNotification";
import Image from "next/image";
import Link from "@/components/AdminLink";
import { ChevronDown, LogOut, User, KeyRound } from "lucide-react";
import { getImageUrl } from "@/lib/getImageUrl";
import { toast } from "react-toastify";

const AdminHeader = () => {
  const pathname = usePathname();
  const section = ({ dashboard: "Dashboard", advertising: "Advertising analytics", users: "Users", offers: "Subscriptions & offers", activities: "Activities", category: "Categories", content: "Content", faq: "FAQs", support: "Support", notification: "Notifications", profile: "Profile", "reset-password": "Reset password" } as Record<string, string>)[pathname.split("/")[2]] || "Workspace";
  const profileButtonRef = useRef<HTMLButtonElement>(null);
  const [showDropdown, setShowDropdown] = useState(false);

  const [adminName, setAdminName] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [imageUrl, setImageUrl] = useState("");

  const dropdownRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const loadAdmin = () => {
    setAdminName(localStorage.getItem("name") || "Admin");
    setAdminEmail(localStorage.getItem("email") || "admin@example.com");
    setImageUrl(localStorage.getItem("image") || "");
  };

  loadAdmin();

  // 🔔 listen for profile updates
  window.addEventListener("storage", loadAdmin);

  return () => {
    window.removeEventListener("storage", loadAdmin);
  };

  }, []);

  // 🔑 Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setShowDropdown(false);
      }
    };

    if (showDropdown) {
      document.addEventListener("mousedown", handleClickOutside);
    }

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [showDropdown]);

  const handleLogout = async () => {
    try {
      const response = await fetch("/api/admin/logout", { method: "POST" });
      if (!response.ok) throw new Error("Logout failed");
      for (const key of ["token", "name", "email", "image"]) localStorage.removeItem(key);
      window.location.assign("/admin/login");
    } catch {
      toast.error("Couldn’t log out. Please try again.");
    }
  };

  return (
    <>
      <header className={styles.header}>
        <div className="container">
          <div className="row justify-content-between align-items-center">
            <div className="col-5 col-md-5"><div className={styles.breadcrumb}><span>Workspace</span><span aria-hidden="true">/</span><strong>{section}</strong></div></div>
            <div className="col-7 col-md-7">
              <div className="header-menu">
                <ul className="header-menu-list">
                  <li className="nav-item">
                    <SupportNotification />
                  </li>

                  <li className="nav-item">
                    <div
                      className="profile-nav-wrapper position-relative"
                      ref={dropdownRef}
                      onKeyDown={event => { if (event.key === "Escape") { setShowDropdown(false); profileButtonRef.current?.focus(); } }}
                    >
                      <button
                        type="button"
                        className={`header-link-btn profile_btn ${styles.profileButton}`}
                        ref={profileButtonRef}
                        aria-label="Admin profile options"
                        aria-expanded={showDropdown}
                        aria-controls="admin-profile-dropdown"
                        onClick={() => setShowDropdown((prev) => !prev)}
                      >
                        <Image
                          src={getImageUrl(imageUrl) || "/assets/images/default-avatar.png"}
                          alt=""
                          width={32}
                          height={32}
                          className="rounded-circle"
                          onError={() => { if (imageUrl) setImageUrl(""); }}
                          unoptimized
                        />
                        <span className={styles.profileName}>{adminName || "Admin"}<small>Administrator</small></span>
                        <ChevronDown
                          className="profile-chevron"
                          size={16}
                          aria-hidden="true"
                        />
                      </button>

                      {showDropdown && (
                        <div id="admin-profile-dropdown" className="profile-list-dropdown profile-drop">
                          <ul className="list-unstyled mb-0">
                            <li>
                              <div className="profile-list-preview">
                                <span className="profile-img">
                                  <Image
                                    src={
                                      getImageUrl(imageUrl) ||
                                      "/assets/images/default-avatar.png"
                                    }
                                    alt="Profile"
                                    width={40}
                                    height={40}
                                    className="rounded-circle"
                                    onError={() => { if (imageUrl) setImageUrl(""); }}
                                    unoptimized
                                  />
                                </span>
                                <span className="profile-detail">
                                  <span className="profile-name">
                                    {adminName}
                                  </span>
                                  <span className="profile-email">
                                    {adminEmail}
                                  </span>
                                </span>
                              </div>
                            </li>

                            <li>
                              <Link
                                href="/admin/profile"
                                className="profile-links-list"
                              >
                                <span className="navicon">
                                  <User />
                                </span>
                                Profile Details
                              </Link>

                              <Link
                                href="/admin/reset-password"
                                className="profile-links-list"
                              >
                                <span className="navicon">
                                  <KeyRound />
                                </span>
                                Reset Password
                              </Link>
                            </li>

                            <li>
                              <button type="button" className={`profile-links-list ${styles.logout}`} onClick={handleLogout}>
                                <span className="navicon"><LogOut /></span>
                                Logout
                              </button>
                            </li>
                          </ul>
                        </div>
                      )}
                    </div>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      </header>
    </>
  );
};

export default AdminHeader;
