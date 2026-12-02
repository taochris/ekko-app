#!/usr/bin/env node
/**
 * Soumission IndexNow (Bing / moteurs participants) pour https://www.vosekko.com.
 *
 * Modes :
 *   node scripts/indexnow.mjs --changed   (défaut en postbuild Vercel production : soumet uniquement
 *                                          les URLs publiques ajoutées/modifiées/supprimées dans le dernier commit)
 *   node scripts/indexnow.mjs --all       (soumet les 18 URLs publiques du sitemap)
 *   node scripts/indexnow.mjs --all-except-produit (soumet les 17 URLs hors /produit)
 *   node scripts/indexnow.mjs --urls=u1,u2
 *   Ajouter --dry-run pour vérifier sans envoyer, ou --force pour exécuter hors VERCEL_ENV=production.
 */
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

const HOST = "www.vosekko.com";
const SITE_URL = `https://${HOST}`;
const KEY_FILENAME = "78e3afa0554b44168244144ff888fb2d.txt";
const KEY_PATH = path.join(process.cwd(), "public", KEY_FILENAME);
const ENDPOINT = "https://api.indexnow.org/indexnow";
const LOG_PATH = path.join(process.cwd(), ".indexnow-last-run.json");

// Chemins strictement privés / techniques : jamais soumis, même en cas d'erreur de mapping
const FORBIDDEN_PREFIXES = [
  "/v/",
  "/c/",
  "/capsule",
  "/compte",
  "/account",
  "/payment-success",
  "/preview",
  "/api",
  "/recit-dune-vie",
  "/i/",
];

const STATIC_FILE_TO_PATH = new Map([
  ["app/page.tsx", ""],
  ["app/components/HomePage.tsx", ""],
  ["app/produit/page.tsx", "/produit"],
  ["app/produit/layout.tsx", "/produit"],
  ["app/numerique/page.tsx", "/numerique"],
  ["app/comment-ca-marche/page.tsx", "/comment-ca-marche"],
  ["app/faq/page.tsx", "/faq"],
  ["app/blog/page.tsx", "/blog"],
  ["app/blog/layout.tsx", "/blog"],
  ["app/cgv/page.tsx", "/cgv"],
]);

const STATIC_PUBLIC_PATHS = ["", "/produit", "/numerique", "/comment-ca-marche", "/faq", "/blog", "/cgv"];

function getBlogSlugs() {
  const blogDir = path.join(process.cwd(), "app", "blog");
  if (!fs.existsSync(blogDir)) return [];
  return fs
    .readdirSync(blogDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
}

function getAllPublicUrls() {
  const slugs = getBlogSlugs().filter((s) =>
    fs.existsSync(path.join(process.cwd(), "app", "blog", s, "page.tsx"))
  );
  return [
    ...STATIC_PUBLIC_PATHS.map((p) => `${SITE_URL}${p}`),
    ...slugs.map((s) => `${SITE_URL}/blog/${s}`),
  ];
}

function isSafePublicUrl(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" || u.hostname !== HOST) return false;
    const p = u.pathname === "/" ? "" : u.pathname.replace(/\/$/, "");
    for (const bad of FORBIDDEN_PREFIXES) {
      if (p === bad.replace(/\/$/, "") || u.pathname.startsWith(bad)) return false;
    }
    if (STATIC_PUBLIC_PATHS.includes(p)) return true;
    if (/^\/blog\/[a-z0-9-]+$/.test(p)) return true;
    return false;
  } catch {
    return false;
  }
}

function mapFileToPublicUrls(file) {
  const norm = file.replaceAll("\\", "/");
  if (STATIC_FILE_TO_PATH.has(norm)) {
    return [`${SITE_URL}${STATIC_FILE_TO_PATH.get(norm)}`];
  }
  const blogMatch = norm.match(/^app\/blog\/([a-z0-9-]+)\/(page|layout)\.tsx$/);
  if (blogMatch) {
    // Soumet l'article ajouté/modifié/supprimé ainsi que l'index /blog
    return [`${SITE_URL}/blog/${blogMatch[1]}`, `${SITE_URL}/blog`];
  }
  return [];
}

function getChangedPublicUrls() {
  const prevSha = process.env.VERCEL_GIT_PREVIOUS_SHA;
  const currSha = process.env.VERCEL_GIT_COMMIT_SHA || "HEAD";
  let range = "HEAD~1..HEAD";
  if (prevSha && /^[0-9a-f]{7,40}$/i.test(prevSha) && !/^0+$/.test(prevSha)) {
    try {
      execSync(`git cat-file -e ${prevSha}^{commit}`, { stdio: "ignore" });
      range = `${prevSha}..${currSha}`;
    } catch {
      range = "HEAD~1..HEAD";
    }
  }
  let files = [];
  try {
    const out = execSync(`git diff --name-only ${range}`, { encoding: "utf8" });
    files = out.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  } catch {
    try {
      const out = execSync(`git show --pretty="" --name-only ${currSha}`, { encoding: "utf8" });
      files = out.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    } catch (err) {
      console.warn("[IndexNow] Impossible d'inspecter git diff :", err.message);
      return [];
    }
  }
  const urls = new Set();
  for (const f of files) {
    for (const u of mapFileToPublicUrls(f)) urls.add(u);
  }
  return Array.from(urls);
}

function recordResult(entry) {
  const line = `[IndexNow] ${entry.timestamp} status=${entry.status} count=${entry.urlList.length} mode=${entry.mode} urls=${JSON.stringify(entry.urlList)}${entry.error ? ` error=${entry.error}` : ""}`;
  if (entry.error) console.error(line);
  else console.log(line);
  try {
    fs.writeFileSync(LOG_PATH, JSON.stringify(entry, null, 2));
  } catch {
    // ignore read-only FS
  }
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const force = args.includes("--force");
  const modeAll = args.includes("--all");
  const modeAllExceptProduit = args.includes("--all-except-produit");
  const urlsArg = args.find((a) => a.startsWith("--urls="));

  // En postbuild automatique, ne tourner qu'en production Vercel
  if (!force && !dryRun && !modeAll && !modeAllExceptProduit && !urlsArg && process.env.VERCEL_ENV !== "production") {
    console.log(`[IndexNow] Ignoré (VERCEL_ENV=${process.env.VERCEL_ENV ?? "local"} !== production). Utilisez --force pour forcer.`);
    return;
  }

  if (!fs.existsSync(KEY_PATH)) {
    recordResult({
      timestamp: new Date().toISOString(),
      mode: "error",
      status: 0,
      urlList: [],
      error: `Fichier clé introuvable: ${KEY_PATH}`,
    });
    return;
  }
  const key = fs.readFileSync(KEY_PATH, "utf8").trim();

  let rawUrls = [];
  let mode = "changed";
  if (urlsArg) {
    mode = "custom";
    rawUrls = urlsArg.slice("--urls=".length).split(",").map((s) => s.trim()).filter(Boolean);
  } else if (modeAllExceptProduit) {
    mode = "all-except-produit";
    rawUrls = getAllPublicUrls().filter((u) => u !== `${SITE_URL}/produit`);
  } else if (modeAll) {
    mode = "all";
    rawUrls = getAllPublicUrls();
  } else {
    rawUrls = getChangedPublicUrls();
  }

  const urlList = Array.from(new Set(rawUrls)).filter(isSafePublicUrl);

  if (urlList.length === 0) {
    recordResult({
      timestamp: new Date().toISOString(),
      mode,
      status: "skipped_no_public_page_changes",
      urlList: [],
    });
    return;
  }

  const payload = {
    host: HOST,
    key,
    keyLocation: `${SITE_URL}/${KEY_FILENAME}`,
    urlList,
  };

  if (dryRun) {
    recordResult({
      timestamp: new Date().toISOString(),
      mode: `${mode}:dry-run`,
      status: "dry-run",
      urlList,
      payload,
    });
    return;
  }

  try {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify(payload),
    });
    const text = await res.text().catch(() => "");
    recordResult({
      timestamp: new Date().toISOString(),
      mode,
      status: res.status,
      ok: res.ok,
      responseBody: text.slice(0, 300),
      urlList,
      ...(res.ok ? {} : { error: `HTTP ${res.status} ${text.slice(0, 200)}` }),
    });
  } catch (err) {
    recordResult({
      timestamp: new Date().toISOString(),
      mode,
      status: "network_error",
      urlList,
      error: err.message,
    });
  }
}

main();
