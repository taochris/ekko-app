import { getAdminFirestore } from "./firebaseAdmin";
import { FieldValue } from "firebase-admin/firestore";

const dayMs = 86400000;
export function clock(now = new Date()) {
  const date = now.toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
  const hour = now.toLocaleTimeString("fr-FR", { timeZone: "Europe/Paris", hourCycle: "h23", hour: "2-digit", minute:"2-digit" }).slice(0,2);
  return { date, hour, day: Math.floor(Date.parse(date)/dayMs) };
}
const slot = (day: number) => "settings/audience_v1_" + day % 31;

export async function increment(page: string, entry: boolean) {
  const db = getAdminFirestore();
  const {date, hour, day} = clock();
  const ref = db.doc(slot(day));
  await db.runTransaction(async tx => {
    const old = await tx.get(ref);
    const add = FieldValue.increment(1);
    tx.set(ref, { date, documents:add, pages:{[page]:add}, hours:{[hour]:add},
      ...(entry ? {entries:add, landing:{[page]:add}, arrivals:{[hour]:add}} : {}) },
      {merge:old.get("date") === date});
  });
}

export async function report() {
  const db = getAdminFirestore();
  const {date, day} = clock();
  const refs = Array.from({length:30}, (_,i)=>db.doc(slot(day-i)));
  const docs = await db.getAll(...refs);
  return {today:date, days:docs.flatMap((snap,i)=>{
    const row = snap.data();
    if (!row || row.date !== new Date((day-i)*dayMs).toISOString().slice(0,10)) return [];
    const {date, documents, entries=0, pages, hours, landing={}, arrivals={}} = row;
    return [{date, documents, entries, pages, hours, landing, arrivals}];
  })};
}
