import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const root = process.cwd();

test("AuthLayout and AuthCard implement shadcn login-03 layout with official RabaLaba logo and zero fake terminal", () => {
  assert.equal(
    existsSync(join(root, "src/features/auth/components/auth-shell.tsx")),
    false,
  );
  const layoutSrc = readFileSync(
    join(root, "src/app/layouts/auth-layout.tsx"),
    "utf8",
  );
  assert.match(layoutSrc, /bg-muted/);
  assert.match(layoutSrc, /<Auth3DStage\s*\/>/);
  assert.match(layoutSrc, /common\.back_to_home/);
  assert.match(layoutSrc, /common\.language/);
  assert.match(layoutSrc, /common\.theme/);

  const cardSrc = readFileSync(
    join(root, "src/features/auth/components/auth-card.tsx"),
    "utf8",
  );
  assert.match(cardSrc, /max-w-sm/);
  assert.match(cardSrc, /<Radio\b/);
  assert.match(cardSrc, /Raba<span className="text-primary">Laba<\/span>/);
  assert.match(cardSrc, /Terminal/);
  assert.match(cardSrc, /<Card\b/);
  assert.match(cardSrc, /<CardHeader className="text-center">/);
  assert.doesNotMatch(
    cardSrc,
    /bg-slate-950|animate-pulse|auth\.shell\.|GalleryVerticalEnd|Acme/,
  );
});

test("LoginPage and RegisterPage use login-03 Google-first FieldGroup, semantic labels, redirect preservation, and no Apple or dead links", () => {
  const loginSrc = readFileSync(join(root, "src/pages/login.tsx"), "utf8");
  const registerSrc = readFileSync(
    join(root, "src/pages/register.tsx"),
    "utf8",
  );

  for (const [name, src] of [
    ["login.tsx", loginSrc],
    ["register.tsx", registerSrc],
  ]) {
    assert.match(src, /<FieldGroup>/, `${name} must use shadcn FieldGroup`);
    assert.match(
      src,
      /<FieldSeparator[^>]*bg-card/,
      `${name} must use FieldSeparator matching bg-card`,
    );
    assert.ok(
      src.indexOf("<GoogleAuthButton") < src.indexOf("<FieldSeparator"),
      `${name} must render GoogleAuthButton above FieldSeparator (login-03 layout)`,
    );
    assert.match(
      src,
      /<FieldLabel htmlFor=/,
      `${name} must use accessible FieldLabel bound via htmlFor`,
    );
    assert.doesNotMatch(
      src,
      /Apple|href="#"|animate-bounce/i,
      `${name} must omit Apple login, dead href="#" links, and decorative bounce`,
    );
  }

  assert.match(
    loginSrc,
    /to=\{`\/register\?redirect=\$\{encodeURIComponent\(redirect\)\}`\}/,
  );
  assert.match(
    registerSrc,
    /to=\{`\/login\?redirect=\$\{encodeURIComponent\(redirect\)\}`\}/,
  );
});

test("auth locales remove obsolete fake-stat auth.shell keys and contain no em dashes", () => {
  for (const lang of ["id", "en"]) {
    const json = JSON.parse(
      readFileSync(join(root, `src/assets/locales/${lang}.json`), "utf8"),
    );
    assert.equal(
      "shell" in json.auth,
      false,
      `${lang}.json auth.shell fake-stat block must be removed`,
    );
    assert.doesNotMatch(
      JSON.stringify(json.auth),
      /\u2014/,
      `${lang}.json auth must not contain em dashes`,
    );
  }
});

test("Auth3DStage runs Three.js transparently with reduced-motion and proper WebGL cleanup", () => {
  const stageSrc = readFileSync(
    join(root, "src/features/auth/components/auth-3d-stage.tsx"),
    "utf8",
  );
  assert.match(stageSrc, /import\("three"\)/);
  assert.match(stageSrc, /usePrefersReducedMotion/);
  assert.match(stageSrc, /setClearColor\(0x000000,\s*0\)/);
  assert.match(stageSrc, /renderer\.dispose\(\)/);
  assert.match(stageSrc, /visibilitychange/);
  assert.doesNotMatch(stageSrc, /\bfont-mono\b/);
});
