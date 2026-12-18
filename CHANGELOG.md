# Changelog — Mika AI Web UI Refactor

## Design System
- Created `frontend/src/styles/tokens.css` with a strict 8px spacing scale, 3-tier color system (`--color-bg`, `--color-sidebar-bg`, `--color-surface`, `--color-elevated`), semantic colors (`primary`, `muted`, `border`, `success`, `danger`), type scale (`12/14/16/20/28/36px`), unified border-radius tokens (`8px` controls, `12px` cards, `16px` composer, `full` pills/avatars), subtle 6–8% opacity borders, and soft shadows.
- Updated `frontend/src/index.css` to import `tokens.css`, enforce Inter typography (`14px` body, `1.5` line-height, `600` headings), add `focus-visible` rings (`2px` primary at 40%), `.mika-interactive` hover/active states, `animate-mika-float` (3s), and `animate-mika-cursor` blinking cursor.

## Sidebar
- Updated `frontend/src/components/sidebar/CollapsedRail.js` to a `56px` icon-only rail with `200ms ease-out` transition and removed the visible right border in favor of `--color-sidebar-bg`.
- Updated `frontend/src/components/Sidebar.js` to remove the visible right border, add a global search trigger (`⌘K`) at the top, and style the "New chat" button as a primary action with a `⌘⇧O` shortcut hint.
- Updated `frontend/src/components/sidebar/SidebarChatList.js` to group recent chats by date (`Today`, `Yesterday`, `Previous 7 Days`, `Previous 30 Days`, and by month) and auto-rename generic `"Hi"` / `"hello"` / `"New chat"` titles using up to 6 words from the first user message.

## Top Bar
- Updated `frontend/src/components/Header.js` to a `56px` sticky header with a scroll-triggered bottom border/shadow and a `lg:hidden` (`<1024px`) hamburger button for the overlay drawer.

## Empty State & Composer
- Refactored `frontend/src/components/chat/WelcomeScreen.js` to center within `768px`, display a `32px` time-aware greeting (`Good morning/afternoon/evening`), `15px` muted subtitle, `72px` floating mascot (hidden below `640px`), and compact pill-style suggestion chips with 3 rotating dynamic prompts.
- Updated `frontend/src/components/ChatComposer.js` to `768px` max-width, sticky bottom positioning with a top gradient fade, and `12px` (`px-3`) mobile side padding.

## Chat Messages
- Updated `frontend/src/components/ChatArea.js` to center the message column at `768px` (`max-w-[768px]`).

## Model Picker Dropdown
- Updated `frontend/src/components/ModelSelectDropdown.js` container to `440px` width, `max-h-[min(640px,80vh)]`, `16px` radius, `8%` border opacity, `0 12px 40px rgba(0,0,0,0.12)` shadow, `backdrop-blur-[20px]` on a `96%`-opaque surface (`#f8f9fa` light / `#181c26` dark), and `160ms` scale/fade open-close animation.
- Updated the search input to `36px` height with `:focus-visible` ring only and `"Search models…"` placeholder.
- Added `.mika-model-scroll` in `frontend/src/index.css` with `24px` top/bottom `mask-image` gradient fades and a `6px` hover-only scrollbar.
