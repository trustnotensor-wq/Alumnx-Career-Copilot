import type { FocusEvent, KeyboardEvent, MouseEvent, SyntheticEvent } from "react"

export const chatOptions = (cancel: () => void) => {
  const close = (details: HTMLDetailsElement, restoreFocus: boolean) => {
    if (restoreFocus) details.querySelector("summary")?.focus()
    details.open = false
    cancel()
  }
  const onKeyDown = (event: KeyboardEvent<HTMLDetailsElement>) => {
    if (event.key !== "Escape" || !event.currentTarget.open) return
    event.preventDefault()
    close(event.currentTarget, true)
  }
  const onBlur = ({ currentTarget, relatedTarget }: FocusEvent<HTMLDetailsElement>) => {
    if (relatedTarget instanceof Node && !currentTarget.contains(relatedTarget))
      close(currentTarget, false)
  }
  const onToggle = ({ currentTarget }: SyntheticEvent<HTMLDetailsElement>) => {
    if (!currentTarget.open) cancel()
  }
  const onCancel = ({ currentTarget }: MouseEvent<HTMLButtonElement>) => {
    const details = currentTarget.closest("details")
    if (details) close(details, true)
  }
  return { events: { onKeyDown, onBlur, onToggle }, onCancel }
}
