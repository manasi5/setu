# Design notes

## Sitemap

    /                      Landing: how it works, features, benefits, prices
    /signup /login         Google or email
    /forgot /reset
    /welcome               Workshop name, then sample or own rejection
    /app                   Command Centre (first screen: what needs you, by customer, and the week ahead)
      /app/customers       Customers
      /app/customers/:id   Rejections and promises of one customer
      /app/rejections      List (open, then replied), or Workflow (every stage from complaint to closed)
      /app/rejections/new  Customer + file or pasted email
      /app/rejections/:id  Investigation > Details > Questions > Answers > Reply
      /app/people          Operators
      /app/settings        Workshop, AI, plan
      /app/profile         Photo, name, email, password
    /mobile                The same app in a phone-sized frame, for a computer
    /o/:link               Operator, no login

## Flows

    Owner:    upload > check details > choose person > share link > accept answers > draft > approve > download > note promise
    Operator: open link > speak, photo or write > one follow-up if unclear > done
    No reply: reminder 1 > reminder 2 > "Call or ask someone else"

## Workflow map (CRM stage to work in Setu)

| Customer stage | Work in Setu | Comes from |
|---|---|---|
| Complaint received | Check the details | case status `details` |
| Investigation | Ask the operator | `collecting`, answers still missing |
| Evidence review | Check the answers | everyone asked has answered |
| Customer reply | Approve and send the reply | `review` |
| Follow-up | Keep what you promised | approved, with an open promise |
| Closed | Nothing left to do | approved, no open promise |

The rules are in `src/lib/workflow.ts`. Nobody moves a card by hand.

The diagram above the stages (`src/components/Network.tsx`) is drawn like a neural network: customers, rejections, answers received, workflow step. Bright lines are saved records, faint lines are possible ways. It is a picture of the workflow; no model runs behind it.

## Rules (from the "unslop your UI" video)

| Rule | How Setu follows it |
|---|---|
| No coloured left borders | None used |
| Delete extra text | No helper line unless it changes what someone does |
| Never nest modals | One dialog at a time |
| Plain copy | Buttons say what they do |
| Critique, then delete | No stat cards, filters or welcome text |
| Badges are for exceptions | Only late, reminder due, not clear, not confirmed |
| No layout shift | Fixed heights for media, errors, busy buttons, text boxes and field notes |
| Full row clickable | Every list |
| Study real apps | Lists, tabs and forms in their usual places |
| One skeleton | `Loading` in `src/components/ui.tsx` |

## System

| Token | Value | Use |
|---|---|---|
| Teal | `#0f7f8e` | The one main action on a screen, and decisions |
| Light teal | `#5fcbd8` | Work done by Setu itself, and focus rings |
| Night | `#0e161d` | Page |
| Deep night | `#091016` | Sidebar, top and bottom bars |
| Steel | `#15202a` | Lists and fields |
| Grey | `#9db0bc` | Second lines |
| Amber | `#f2b56b` on `#35291a` | Needs attention, nothing else |
| Red | `#ff8f7a` | Delete, errors |

The colours come from the factory-floor reference image (29 December 2026): night blue, steel and one teal. That image is the hero and the sign-in picture (`public/photos/factory*.jpg`). Its panel named another company, so that panel is blurred in the file. Sign-in uses it full screen, with the form in a solid panel. Who owns the image is not known. `operator.jpg` is CC BY-SA 4.0 and credited in the landing footer.

The owner's screens open dark. A button in the sidebar (top bar on a phone) switches them to light, and the choice is kept in that browser (`src/lib/theme.ts`). They have a sidebar from 768 px up. Below that, a top bar holds the person's photo and a bottom bar holds the five main pages. The operator's phone page is always light (`.light` in `src/index.css`), to stay readable on a bright shop floor.

One typeface, Anek, which covers Latin and Devanagari in the same style. Buttons are 40 px in the office screens and 64 px or more for operators. Related things sit 12 px apart, sections 32 to 40 px.
