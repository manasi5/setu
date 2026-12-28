# Design notes

## Sitemap

    /                      Landing
    /signup /login /forgot /reset
    /welcome               Workshop name, then sample or own rejection
    /app                   Customers (first screen: open issue, days left, promise)
      /app/customers/:id   Rejections and promises of one customer
      /app/rejections      Open, then replied
      /app/rejections/new  Customer + file or pasted email
      /app/rejections/:id  Details > Questions > Answers > Reply
      /app/people          Operators
      /app/settings        Workshop, AI, plan
    /o/:link               Operator, no login

## Flows

    Owner:    upload > check details > choose person > share link > accept answers > draft > approve > download > note promise
    Operator: open link > speak, photo or write > one follow-up if unclear > done
    No reply: reminder 1 > reminder 2 > "Call or ask someone else"

## Rules (from the "unslop your UI" video)

| Rule | How Setu follows it |
|---|---|
| No coloured left borders | None used |
| Delete extra text | No helper line unless it changes what someone does |
| Never nest modals | One dialog at a time |
| Plain copy | Buttons say what they do |
| Critique, then delete | No stat cards, filters or welcome text |
| Badges are for exceptions | Only late, reminder due, not clear, not confirmed |
| No layout shift | Fixed heights for media, errors and busy buttons |
| Full row clickable | Every list |
| Study real apps | Lists, tabs and forms in their usual places |
| One skeleton | `Loading` in `src/components/ui.tsx` |

## System

| Token | Value | Use |
|---|---|---|
| Electric blue | `#2563eb` | The one main action on a screen |
| Near-black navy | `#050c1b` | Page |
| Navy | `#0b1730` | Lists and fields |
| Blue grey | `#9db0d0` | Second lines |
| Orange | `#ffb46b` on `#3a2614` | Needs attention, nothing else |
| Red | `#ff8f7a` | Delete, errors |
| Glow | `#38b6ff` | Landing page dial and lines only |

The owner's screens are dark with a sidebar. The operator's phone page is light (`.light` in `src/index.css`), to stay readable on a bright shop floor.

One typeface, Anek, which covers Latin and Devanagari in the same style. Buttons are 40 px in the office screens and 64 px or more for operators. Related things sit 12 px apart, sections 32 to 40 px.
