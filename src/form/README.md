# Forms (`useAsyncForm` + grest-ts schemas)

How to build a create/edit form with grest-react-kit. The golden rule:

> **The form binds the wire schema literally. Validation is the schema's job, not yours.**

A correct form is mostly declarative — `init` loads, `onSubmit` sends, the inputs
bind to schema fields, and grest-ts + react-kit handle validation and error
display. If you find yourself hand-writing a form interface, remapping fields, or
calling `setValidationError`, you've left the happy path.

## Canonical shape

```tsx
import {useAsyncForm, Form, TextInput, PasswordInput, FormSubmitButton} from "grest-react-kit"
import {type CreateItemRequest} from "@app/api"   // = typeof IsCreateItemRequest.infer

export function EditItem({id}: {id: string}) {
    const {api} = useApi()
    const isNew = id === "new"

    const [F] = useAsyncForm<CreateItemRequest>({
        init: async () => isNew
            ? {name: "", secret: ""}                       // empty values, not a hand-built shape
            : await api.item.get({itemId: id as tItemId}), // load ONE item, don't list()-and-find
        onSubmit: async (data) => {
            if (isNew) await api.item.create(data)         // pass the wire shape straight through
            else       await api.item.update({itemId: id, ...data})
            onClose()                                      // then refresh your list however the app does
            return true
        },
    }, [id])

    return <Form prop={F}>
        <table className="form"><tbody>
            <tr><td>Name</td>  <td><TextInput prop={F.name} className="wide"/></td></tr>
            <tr><td>Secret</td><td><PasswordInput prop={F.secret} className="wide"/></td></tr>
            <tr><td></td>      <td><FormSubmitButton/></td></tr>
        </tbody></table>
    </Form>
}
```

That's it. No `interface ItemForm`, no per-field validation, no error banners.

## How validation actually flows

1. `onSubmit` calls `api.item.create(data)`. grest-ts validates `data` against the
   contract's input schema and **throws `VALIDATION_ERROR`** if it fails.
2. `FormRoot.submit` catches it: a `VALIDATION_ERROR` is mapped **by issue path**
   onto the matching form fields; **any other** thrown error becomes the
   form-level submit error.
3. Each input renders its **own** `validationError.msg` (see `TextInput`,
   `NumberInput`, `FileUpload`). The `<Form>` auto-renders the form-level submit
   error as a `TipBox` ("Please go over the form…").
4. Editing any field clears that field's error **and** the submit `TipBox`.

So: an empty required `name` becomes an inline error under the Name input with
**zero** form code — because the schema says `name: IsString.trim.nonEmpty`.

## Rules

- **Type the form from the schema.** `useAsyncForm<typeof IsCreateX.infer>` (export
  the inferred request type from your `api` package). Never hand-write an `XForm`
  interface — the wire schema is the single source of truth for the shape.
- **Load one item with a `get({id})` endpoint.** Add `get` to the contract; never
  `list()` then `.find()`.
- **Pass the wire shape through.** `create(data)` / `update(data)`. Selecting a few
  fields for a different endpoint is fine; *reshaping* values (flattening a nested
  field, rebuilding an object) is the smell to avoid.
- **Two schemas for two realities.** Create and update are different shapes:
  - **Create** — required fields (e.g. a new item *must* have a secret).
  - **Update** — every field optional; one left `undefined` is **skipped
    server-side** (keeps the existing value), so a rename-only edit doesn't touch
    the secret.
  - Don't force one schema to serve both.
- **Validation lives in the schema, never in the component.**
  - ❌ `throw new Error("Enter a secret")` in `onSubmit` → becomes a generic submit
    popup, not a field error.
  - ❌ `F.x.setValidationError(...)` to enforce "required".
  - ✅ Make the field's *schema* express the rule (`IsString.trim.nonEmpty`,
    `IsFile`, `maxLength`, a branded `refine`, …) and let it surface automatically.
- **Reuse the primitives.** Inputs render their own errors. `FormSubmitButton` is
  auto-disabled until the form is changed. `DeleteObjectSection` is the standard
  delete-confirm. `Tabs` organizes multi-section forms. `TipBox` is the
  intent-styled note box (`success`/`warning`/`danger`/`neutral`). Don't hand-roll
  any of these.

## Gotchas that cost real time

### "Required" must be a *type-level* fact, not a refine on an optional

`orUndefined` short-circuits validation: when a value is `undefined`, the validator
returns **valid before refinements run**. So this **never fires**:

```ts
text: IsString.orUndefined.refine(t => !!t, REQUIRED)   // ❌ undefined passes, refine skipped
```

To make a field required, type it required (no `orUndefined`):

```ts
text: IsString.trim.nonEmpty                            // ✅ empty/undefined is a validation error
```

This is exactly why create (required) and update (optional) must be **separate
schemas** — a single field can't be "optional in the type but required in
validation."

### Tagged unions: use `IsDiscriminated`, not `IsUnion`

A plain `IsUnion` validates each variant against throwaway issues and, on failure,
reports **one generic union error** at the union's path — which doesn't map to any
input. `IsDiscriminated("via", {…})` validates the matching variant and **keeps its
field error at `field.subfield`**, so react-kit maps it onto the right input.

Render union branches with `.when`:

```ts
secret: IsDiscriminated("via", {
    file: IsObject({via: IsLiteral("file"), file: IsFile}),
    text: IsObject({via: IsLiteral("text"), text: IsString.trim.nonEmpty}),
})
```
```tsx
{F.secret.when("via", "file", s => <FileUpload prop={s.file}/>)}
{F.secret.when("via", "text", s => <PasswordInput prop={s.text}/>)}
```

### Cross-field rules & confirm fields

A rule spanning two fields (`password === confirm`, `end >= start`) can't live on a
single field. Two clean options:

- **Both fields go to the wire:** put the rule in an `IsObject(...).refine(...)` on
  the parent object — the issue lands at the object path and react-kit surfaces it.
- **The check is UI-only** (a `confirmPassword` that never reaches the server): this
  is the *one* place a component-side check is acceptable. Assert it in `onSubmit`,
  surface it with `F.confirm.setValidationError({msg})` and `return false` — **not**
  a thrown `Error` (which becomes a generic popup). Keep the confirm field out of
  the wire schema; don't reshape it into the request.

## Beyond the basics (larger forms)

Bigger forms compose the same primitives — they don't need a different approach:

- **Multi-section → `Tabs`.** One tab per section (e.g. Settings / Repositories /
  Archive). Each tab `body` is a lazy factory `() => ReactNode` (not inline JSX
  children); they all share the single `<Form prop={F}>` context, so `F` and
  validation work across tabs. Inside a router panel the active tab is the panel's next
  URL segment (`?user=id/tab`, a nested `Tabs` takes the one after); elsewhere it's
  local state. Two `Tabs` side by side in one panel would share a segment (the router
  logs an error): give one a `urlKey` to keep it in its own param (`?user=id&user.key=tab`),
  which also lets a page's `Tabs` deep-link (`?key=tab`). The `tabs` array is plain JS — comment it with `//`, not `{/* */}`
  (JSX comments are only valid inside a JSX tree).
- **New vs edit may differ.** Render a *minimal* create form (just the fields
  needed to create), then on create hand off to the full edit view (re-open the
  editor with the new id). The tabbed full form only exists once the entity does.
- **Seed a new form with `part<T>(partial)`** — cast a partial of the request type
  for `init` instead of hand-listing every field.
- **Child collections: prefer the form array.** A list of sub-resources (repos,
  ids, …) lives in the form array — push/`splice`/`set` on `F.items`, and the
  parent `save` persists the whole array (per-element schema validation maps to
  `items[i]`). Reach for dedicated endpoints only for *genuinely independent* or
  large child resources, and even then prefer a **whole-array replace** mutation
  over per-item `addX`/`removeX` + `F.getForm().reload()`.
- **Not every form is an entity editor.** Login, search/filter, and "binding
  editor" forms (a value that's a list of ids persisted by one mutation) are still
  `useAsyncForm` — type them from an **exported** request schema (never a local
  `interface`), with validation still in the schema. A read-only **viewer** that
  only needs a `DeleteObjectSection` shouldn't fabricate an edit form with a no-op
  `onSubmit` — host the delete with a minimal form, not a fake entity shape.
- **Save feedback: `RkToast.success("…")`.** It renders through the app's mounted
  `RkOverlayHost` — no call-site wiring. On a **create** you typically `onClose()`
  and hand off to the edit view; on an **update**, toast and *keep the form open*
  (don't call `onClose()`) so the user can keep editing.
- **Live/streaming viewer ≠ form `init`.** When a viewer's fields update live from a
  socket/store, load them with a `useSyncExternalStore`-backed hook, not `init`
  (which fetches once). The `useAsyncForm` exists only to host
  `DeleteObjectSection` — same minimal-form idea as the delete-only viewer above.
- **Custom widgets bind to fields directly** via `F.field.val()` / `F.field.set(v)`
  (a color picker, a live preview). A widget needn't be a react-kit input — it
  just reads/writes the field.
- **Destructive actions get their own tab** (Delete / Archive) with a confirm
  (`DeleteObjectSection`, or `RkConfirm` for a one-off) — kept off the main view.
- **Sub-flows are separate `PopupPanel`s** gated by local state (e.g. a "pick from
  GitHub" picker), each with its own loading/error handling.

## Field API (the `F` proxy)

`F.field` exposes: `.val()`, `.set(v)`, `.isChanged()`, `.validationErrors()`,
`.setValidationError({msg})` (rarely needed), and `.when(discriminator, value, render)`
for discriminated unions. Nested fields chain: `F.secret.text`.

## Component cheat-sheet

| Need | Use |
|---|---|
| Form wrapper + context | `<Form prop={F}>` |
| Text / password / number | `TextInput` / `PasswordInput` / `NumberInput` (`className="wide"` = 400px) |
| File | `FileUpload` (single) / `FileMultiUpload` |
| Boolean / choice | `Checkbox` / `Select` |
| Submit | `FormSubmitButton` (auto-disabled until changed; fixed 200px — no `wide`, give `style={{width:"100%"}}` to match a `wide` input) |
| Success feedback | `RkToast.success("…")` — rendered via the mounted `RkOverlayHost`, no call-site wiring |
| Delete confirm | `DeleteObjectSection` |
| Multi-section | `Tabs` |
| Inline note | `TipBox intent="success|warning|danger|neutral"` |
| Card grid (lists) | `Cards` + `Card` (`variant="add"` for a "+" tile) |
| New-form seed | `part<T>(partial)` — cast a partial to the full type for `init` |

## Keeping a `Grid` in sync after a mutation

A `Grid` takes a `tracker`; the edit panel that mutates a row notifies it. Row `id`
is `string | number`, so use the entity's own id and no hashing is needed.

| After | Call | Grid does |
|---|---|---|
| Deleting a row | `tracker.delete(entityId)` | Drops that one row. No refetch. |
| Saving an existing row | `tracker.update(entityId)` | Refetches just that row via `load({...filters, id})`. |
| Creating a row | `tracker.create(newId)` | Reloads the list (position is the server's call). |
| Anything broader | `tracker.refresh()` | Reloads the list. |

A save handler that also creates branches on what it already knows:
`isNew ? tracker.create(saved.id) : tracker.update(id)`.

So `load` must honour `input.id` — return just that row when it's set — or `update`
writes the wrong row into the grid. Reach for `refresh()` only when one op changed
several rows; it throws away the whole page.

## Paging a `Grid`: offset or cursor

`load` is always called with `limit: [offset, count]`. Return `{rows}` and the grid pages by
offset: "Load more" asks for the next `count` rows starting at the rows already on screen, and
a page shorter than `count` means the end.

A store that cannot serve an offset (DynamoDB pages by `LastEvaluatedKey`) returns a token
instead — `{rows, nextCursor}`. The grid hands it back as `input.cursor` on the next load-more
call and stops as soon as a page omits `nextCursor`, so a full final page isn't mistaken for
"there is more". `limit[1]` is still the page size; `limit[0]` can be ignored.

```ts
load={async (q: Filters & GridQuery) => {
    const page = await api.list.call({...q, cursor: q.cursor, take: q.limit![1]});
    return {rows: page.items, nextCursor: page.nextKey};
}}
```

Return `nextCursor` on every page that has a successor — a page that omits it is the last one.
A filter, sort or `reloadKey` change, and `tracker.refresh()` / `create`, restart at the first
page with the held token dropped (a first-page call never carries a `cursor`); the extra pages
a user had loaded are not restored.
