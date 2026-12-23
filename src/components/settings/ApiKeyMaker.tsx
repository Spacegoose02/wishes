"use client";
import { useActionState } from "react";
import { makeApiKey } from "@/app/actions/account";
import { SubmitButton } from "@/components/SubmitButton";
import { CopyButton } from "@/components/CopyButton";
import { SCOPES, SCOPE_LABELS } from "@/lib/scopes";

// Makes a new API key and shows it this one time.
export function ApiKeyMaker() {
  const [state, action] = useActionState(makeApiKey, {});
  return (
    <div className="stack">
      {state.token && (
        <div className="alert ok stack m0">
          <strong>Here&apos;s the key for {state.name}. Copy it now: Wishes won&apos;t show it again.</strong>
          <div className="row nowrap">
            <input readOnly value={state.token} aria-label="New API key" onFocus={(e) => e.currentTarget.select()} />
            <CopyButton text={state.token} />
          </div>
        </div>
      )}
      {state.error && <p className="alert error m0">{state.error}</p>}
      <form action={action} className="stack">
        <label>Name it after the app<input name="name" placeholder="Den Duty, or Claude" maxLength={60} required /></label>
        <fieldset className="row gap-8 m0">
          <legend className="small fw-700">What it can do</legend>
          {SCOPES.map((sc) => (
            <label key={sc} className="row nowrap gap-8 small">
              <input type="checkbox" name="scope" value={sc} defaultChecked={sc === "add"} /> {SCOPE_LABELS[sc]}
            </label>
          ))}
        </fieldset>
        <p className="tiny muted m0">
          <strong>Read lists</strong> sees what you see: claims on lists you shop from, never on your own.{" "}
          <strong>Claim and mark bought</strong> can also say you&apos;re getting something. An AI assistant usually wants all three.
        </p>
        <div><SubmitButton className="btn secondary">Make a key</SubmitButton></div>
      </form>
    </div>
  );
}
