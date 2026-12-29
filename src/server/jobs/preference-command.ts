import { cityName } from "@/server/jobs/constraints"
import { cityOptions, type RoleQuery } from "@/server/jobs/query"
import { salaryFloor } from "@/server/jobs/salary"

export type PreferenceEdit = {
  kind: "edit"
  preview: boolean
  field: "city" | "mode" | "salary"
  direction?: "lower" | "raise"
  action: "add" | "remove" | "only" | "clear"
  value: string
}
export type PreferenceCommand =
  | PreferenceEdit
  | {
      kind: "preview" | "apply" | "undo" | "compare" | "clarify"
      field?: PreferenceEdit["field"]
    }

const workMode = (value: string): RoleQuery["mode"] => {
  const mode = value.toLowerCase()
  if (mode === "remote" || mode === "hybrid") return mode
  return /^(office|on[- ]?site)$/.test(mode) ? "office" : null
}

// A bare “include X” might name a skill, employer or person. Recognize common
// city names, and require explicit location wording for other places.
const knownCities = new Set([
  "ahmedabad",
  "bengaluru",
  "bhopal",
  "bhubaneswar",
  "chandigarh",
  "chennai",
  "coimbatore",
  "delhi",
  "faridabad",
  "ghaziabad",
  "greater noida",
  "gurugram",
  "hyderabad",
  "indore",
  "jaipur",
  "kochi",
  "kolkata",
  "lucknow",
  "mumbai",
  "mysore",
  "mysuru",
  "nagpur",
  "navi mumbai",
  "new delhi",
  "noida",
  "pune",
  "surat",
  "thane",
  "thiruvananthapuram",
  "trivandrum",
  "vadodara",
  "visakhapatnam",
])

const cityOnly = /^show me (?:suitable )?(?:jobs|roles) in /i
const editRequest = (command: string) => {
  const also = /^also | (?:too|as well)$/i.test(command)
  return command
    .replace(/^also /i, "")
    .replace(/ (?:too|as well|to (?:my|the) search)$/i, "")
    .replace(/^switched to /i, "switch to ")
    .replace(/^dropped /i, "drop ")
    .replace(/^removed /i, "remove ")
    .replace(/^only considered /i, "only ")
    .replace(cityOnly, also ? "add in " : "only in ")
}

export const preferenceCommand = (text: string): PreferenceCommand | null => {
  const unsafe = text.length > 180 || /[\r\n@:_]/.test(text)
  const question = text.includes("?")
  const input = text
    .trim()
    .replace(/\s+/g, " ")
    .replace(/[.!?]+$/, "")
    .replace(/^(?:yes,? )?please |^yes,? /i, "")
  if (
    /^(?:(?:show me )?what (?:has )?changed(?: and why)?|compare(?: before and after| the changes)?)$/i.test(
      input,
    )
  )
    return { kind: "compare" }
  const operation = input.match(
    /^(preview|apply|confirm|undo|revert)(?: it| that| (?:(?:that|this|the) )?(?:last )?(?:city |mode |salary |filter )?change)?$/i,
  )
  if (operation) {
    if (/^preview$/i.test(operation[1])) return { kind: "preview" }
    if (question || unsafe) return { kind: "clarify" }
    const kind = /^(undo|revert)$/i.test(operation[1]) ? "undo" : "apply"
    if (/city change$/i.test(input)) return { kind, field: "city" }
    if (/mode change$/i.test(input)) return { kind, field: "mode" }
    if (/salary change$/i.test(input)) return { kind, field: "salary" }
    return { kind }
  }
  const hypothetical =
    /^(?:what(?: would change| happens)? if (?:i |we )?|(?:could|can|would) you |preview )/i
  const preview = hypothetical.test(input) || question
  const command = input.replace(hypothetical, "")
  const pay = command.match(
    /^(?:(set|change|lower|raise) (?:the )?(?:minimum salary|salary floor) to |minimum salary (?:of )?|(?:require )?at least )(.+)$/i,
  )
  if (pay) {
    if (unsafe || !salaryFloor(pay[2])) return { kind: "clarify" }
    const verb = pay[1]?.toLowerCase()
    return {
      kind: "edit",
      field: "salary",
      action: "only",
      preview,
      value: pay[2],
      ...(verb === "raise" || verb === "lower" ? { direction: verb } : {}),
    }
  }
  if (
    /^(clear|remove|drop) (?:the )?(?:minimum salary|salary (?:floor|filter|constraint))$/i.test(
      command,
    )
  )
    return unsafe
      ? { kind: "clarify" }
      : { kind: "edit", field: "salary", action: "clear", preview, value: "" }
  if (cityOnly.test(command) && /\bfor\b/i.test(command)) return null
  const request = editRequest(command)
  const local =
    /^(?:included?|add(?:ed)?|remove|clear|drop|only|switch to|change to)\b/i.test(
      request,
    )
  if (
    !local &&
    (!/ only$/i.test(request) ||
      /\b(?:find|search|engineer|developer|analyst|in|teach|course)\b/i.test(
        request,
      ))
  )
    return null
  return unsafe ? { kind: "clarify" } : parseEdit(request, preview)
}

const parseEdit = (request: string, preview: boolean): PreferenceCommand => {
  const clear = request.match(
    /^(?:clear|remove|drop) (?:the )?(city|location|(?:work )?mode)(?: filter| constraint)?$/i,
  )
  if (clear)
    return {
      kind: "edit",
      preview,
      action: "clear",
      field: /mode/i.test(clear[1]) ? "mode" : "city",
      value: "",
    }
  const target = request
    .replace(/^(only in .+) only$/i, "$1")
    .replace(/ (?:jobs|roles)$/i, "")
  const add = target.match(/^(?:included?|add(?:ed)?) (.+)$/i)
  const remove = target.match(/^remove (.+)$/i)
  const only =
    target.match(/^(?:only|switch to|change to) (.+)$/i) ??
    target.match(/^(.+) only$/i)
  const subject = (add ?? remove ?? only)?.[1]
  if (!subject) return { kind: "clarify" }
  const place = /^(?:in |(?:the )?city of )/i
  const value = subject.replace(place, "")
  if (only && /\bor\b/i.test(value)) {
    const cities = cityOptions(value)
    if (
      !cities ||
      !cities.split(" or ").every((name) => knownCities.has(cityName(name)))
    )
      return { kind: "clarify" }
    return {
      kind: "edit",
      action: "only",
      field: "city",
      value: cities,
      preview,
    }
  }
  const mode = workMode(value)
  if (
    !mode &&
    !knownCities.has(cityName(value)) &&
    (!place.test(subject) ||
      !/^\p{L}{2,32}(?: \p{L}{2,16})?$/u.test(value) ||
      /\b(?:or|and|any|anywhere|india|remote|office|hybrid|not|only|except|without)\b/i.test(
        value,
      ))
  )
    return { kind: "clarify" }
  return {
    kind: "edit",
    preview,
    field: mode ? "mode" : "city",
    action: add ? "add" : remove ? "remove" : "only",
    value: mode ?? value,
  }
}

export const changeQuery = (
  query: RoleQuery,
  edit: PreferenceEdit,
): RoleQuery | null => {
  const { field, action, value } = edit
  if (action === "clear") return { ...query, [field]: null }
  if (field === "salary") {
    const salary = salaryFloor(value)
    if (!salary || action !== "only") return null
    if (edit.direction === "lower" && (!query.salary || salary >= query.salary))
      return null
    if (edit.direction === "raise" && (!query.salary || salary <= query.salary))
      return null
    return { ...query, salary }
  }
  if (field === "mode") {
    const mode = workMode(value)
    if (!mode || action !== "only") return null
    return { ...query, mode }
  }
  if (action === "only") return { ...query, city: value }
  const cities = query.city?.split(" or ") ?? []
  const remaining = cities.filter((city) => cityName(city) !== cityName(value))
  const present = remaining.length !== cities.length
  if (action === "remove")
    return present && remaining.length
      ? { ...query, city: remaining.join(" or ") }
      : null
  return present ? null : { ...query, city: [...cities, value].join(" or ") }
}
