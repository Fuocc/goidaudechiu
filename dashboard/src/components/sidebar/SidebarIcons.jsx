// ---- Icon sidebar: Phosphor (#43), màu do CSS đặt qua `color` ----
import {
  CalendarBlank, Bell, Smiley, Tag, Storefront, Users, User, Clock, ArrowSquareOut, Gear, SignOut,
} from '@phosphor-icons/react';

const icon = (Phosphor) => function SidebarIcon() {
  return <Phosphor className="sidebar-icon" size={20} />;
};

export const CalendarIcon = icon(CalendarBlank);
export const BellIcon = icon(Bell);
export const SmileIcon = icon(Smiley);
export const TagIcon = icon(Tag);
export const StoreIcon = icon(Storefront);
export const UsersIcon = icon(Users);
export const UserIcon = icon(User);
export const ClockIcon = icon(Clock);
export const ExternalLinkIcon = icon(ArrowSquareOut);
export const SettingsIcon = icon(Gear);
export const LogOutIcon = icon(SignOut);
