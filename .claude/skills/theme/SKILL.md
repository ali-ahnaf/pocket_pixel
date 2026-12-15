---
name: theme
description: Use when designing, redesigning, restyling or reviewing any screen, card, sheet, form, empty state, toast or mockup in the Pocket Pixel app (packages/app, docs/mock-screens), or when the user says a screen is cluttered, confusing, ugly, dated or hard to use, or asks for better UI, UX, usability, polish, a modern or clean look, or mentions the theme, retro style or pixel look.
---

# Theme: intuitive UX in a retro skin

Pocket Pixel is an expense tracker that looks like a 16-bit RPG menu. Improve the layout, hierarchy and flow as far as the task needs. Keep the skin. "Modern", "clean" and "polished" mean clearer hierarchy and fewer steps here, not rounded corners, soft shadows or gradients.

If usability and retro flavor conflict, usability wins and the flavor moves somewhere harmless, such as an icon or a title.

**REQUIRED:** `react-native-offline` for component, list, keyboard and sizing rules. `pixel-icons` when a sprite is missing.

## Workflow

1. Read the current screen, `src/theme.ts`, and the components you could reuse. Open the closest mockup in `docs/mock-screens/` (start with the `*-redesign.html` files, then the file named after the screen).
2. Write down the one question the screen answers or the one job it does, then what gets in the way today.
3. Design with the UX and retro rules below.
4. For a whole-screen redesign, make an HTML mockup in `docs/mock-screens/` with before, after, what changed and what did not, and get the user's approval before touching app code. For a smaller change, go straight to code.
5. Run the final check.

## UX rules

- One hero per screen: the number or action that answers the question is the largest thing on it. Everything else is visibly quieter.
- One primary (green) button per view. A selected tab or chip may also be green. Put the button where the thumb reaches, and pin it below the scroll area in forms.
- Give numbers meaning: "20,140 left of 60,000", not "39,860".
- Label controls with text. Icon-only is for close, search, add, edit and delete, with an `accessibilityLabel`.
- Choose defaults so the common case takes the fewest taps. Mark optional fields "(optional)".
- When a button is disabled, a line above it says what is missing ("Enter an amount"), as in `LogResourceSheet`.
- Show rare actions only after a tap on the row or a menu.
- Design every state: loading, empty, error with a retry, long text, large amounts, over budget.
- Never use color alone. Pair it with a sign, icon or word.
- Touch targets are at least 44x44, and text is at least 12.

## Retro rules

| Element  | How it looks here                                                                                                                     |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Corners  | Square. No `borderRadius`.                                                                                                            |
| Edges    | Black `color.border`, `ms(4)` on cards and buttons, `ms(2)` or `ms(3)` on small parts                                                 |
| Depth    | Hard bevels and offsets from `shadow`. No blur, gradient or glass.                                                                    |
| Press    | Moves down: `translateY: 2`, plus `shadow.button.pressed` on buttons. Do not fade with opacity.                                       |
| Type     | `font.heading` uppercase for titles and buttons, `font.mono` for labels and numbers, `font.body` for sentences                        |
| Color    | `color` tokens only. Green is income or go, `error` is expense or danger, `tertiary` is transfer or info, `secondary` is warm accent. |
| Progress | Segmented `ProgressBar`, never a smooth bar                                                                                           |
| Icons    | `PixelIcon` sprites. No emoji, vector icons or typed symbols ("+", "×") as icons. The `⛁` that the currency formatters add is fine.   |
| Motion   | Short and snappy. Decorative loops respect reduced motion, as in `RetroAvatar`.                                                       |

Use what exists before drawing your own: `Button`, `Card`, `Window`, `Badge`, `Input`, `Dropdown`, `ProgressBar`, `BottomSheetModal` with `SheetHeader`, `PixelDatePicker`, `PixelLoader`, `showToast`. Confirm destructive actions in a pixel sheet (see `ConfirmDeleteSheet`), not the system `Alert`.

## Voice

Every new or redesigned screen carries the game world in at least one place. Without it the result is a generic finance app with square corners.

| Where                                                     | Voice                                  | Example                                                                |
| --------------------------------------------------------- | -------------------------------------- | ---------------------------------------------------------------------- |
| Section titles, empty states, success                     | Game flavor, still clear on first read | "No adventures yet. Chart your first quest and pack your Quest Chest." |
| Field labels, money actions, errors, delete confirmations | Plain and exact                        | "Amount", "Delete this vault?", "Could not save. Try again."           |

Reuse the app's words: vault (account), drop (transaction), loot (income), gold spent (expense), quest (recurring item, or a goal inside an adventure), adventure (trip), hero (user), wizard (AI). Features without a game name, such as debts, keep their plain name and get flavor in titles and empty states. Do not invent a second name for something that has one, and do not rename existing features unless asked.

Mark real milestones (goal reached, debt cleared, level up) on the screen with a sprite such as `Trophy`, or with a toast if the screen moves on. Toasts pick their own icon from the kind. Show XP only if the code awards it. Routine saves get a plain `success` toast. Close the sheet first, because a toast can be hidden behind an open one. Errors inside a sheet go inline.

## Final check

1. In five seconds, can a new user tell what the screen says and what to do next?
2. With the logo hidden, does it still look and read like Pocket Pixel?
3. Grep your changes for `borderRadius`, hex colors, `Alert.alert`, text glyph icons and opacity press states.
4. Tell the user what changed, what stayed the same, and whether you saw it rendered or only in code.
