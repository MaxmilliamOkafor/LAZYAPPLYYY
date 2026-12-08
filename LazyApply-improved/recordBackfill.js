/*
 * One-time: applied jobs of the 7-8 Dec 2026 run that were never saved on
 * your LazyApply account (36 of 240: 33 the parallel tabs missed, and 3
 * Thales jobs merged into one because Workday gave them all the id
 * "Regular Employee"). They are saved once, at the start of the next run
 * (a run opens the session they are saved under). Your account refuses a
 * second copy of the same job, so nothing is counted twice.
 */
(function () {
  "use strict";
  const g = typeof self !== "undefined" ? self : globalThis;
  const DONE = "lazyBackfill20261208";
  const JOBS = [
 {
  "url": "https://job-boards.greenhouse.io/reddit/jobs/8456475",
  "title": "Client Account Manager, Mid-Market, Benelux (Acquisitions)",
  "companyName": "Reddit",
  "jobBoard": "greenhouse"
 },
 {
  "url": "https://job-boards.greenhouse.io/embed/job_app?for=mongodb&token=8446977",
  "title": "Commercial Account Manager - German Speaking",
  "companyName": "MongoDB",
  "jobBoard": "greenhouse"
 },
 {
  "url": "https://job-boards.greenhouse.io/embed/job_app?for=okta&token=8446246",
  "title": "Solutions Engineer, Auth0",
  "companyName": "Okta",
  "jobBoard": "greenhouse"
 },
 {
  "url": "https://job-boards.greenhouse.io/embed/job_app?for=mongodb&token=8447081",
  "title": "Associate Solutions Architect",
  "companyName": "MongoDB",
  "jobBoard": "greenhouse"
 },
 {
  "url": "https://job-boards.greenhouse.io/embed/job_app?for=n26&token=8456143",
  "title": "Head of Cloud & AI Risk",
  "companyName": "N26",
  "jobBoard": "greenhouse"
 },
 {
  "url": "https://job-boards.greenhouse.io/embed/job_app?for=n26&token=8455968",
  "title": "Head of Cloud & AI Risk",
  "companyName": "N26",
  "jobBoard": "greenhouse"
 },
 {
  "url": "https://job-boards.greenhouse.io/capco/jobs/8456858",
  "title": "Business Analyst - KYC/AML",
  "companyName": "Capco",
  "jobBoard": "greenhouse"
 },
 {
  "url": "https://job-boards.greenhouse.io/wolt/jobs/8446694",
  "title": "Enterprise Partner Manager, Commerce Platform",
  "companyName": "Wolt - English",
  "jobBoard": "greenhouse"
 },
 {
  "url": "https://job-boards.greenhouse.io/nasdaq/jobs/4536321009",
  "title": "Delivery Manager",
  "companyName": "Nasdaq",
  "jobBoard": "greenhouse"
 },
 {
  "url": "https://job-boards.greenhouse.io/embed/job_app?for=bitmovin&token=8974155002",
  "title": "IT Support & Cloud Operations Specialist (all genders)",
  "companyName": "Bitmovin",
  "jobBoard": "greenhouse"
 },
 {
  "url": "https://jobs.workable.com/view/smWGQ5Up5rBEjJYzPY1vdx/hybrid-senior-project-manager-in-edinburgh-at-sword-group",
  "title": "Senior Project Manager",
  "companyName": "Sword Group",
  "jobBoard": "workable"
 },
 {
  "url": "https://job-boards.greenhouse.io/nasdaq/jobs/4536278009",
  "title": "Principal AI Solutions Architect",
  "companyName": "Nasdaq",
  "jobBoard": "greenhouse"
 },
 {
  "url": "https://visa.wd5.myworkdayjobs.com/en-US/visa/job/GB---London-United-Kingdom/Product-Manager_REF089953W",
  "title": "Product Manager",
  "companyName": "Visa",
  "jobBoard": "workday"
 },
 {
  "url": "https://jobs.ashbyhq.com/firstwork/0b1a0595-d38c-46f5-9c55-1d6e95e85089",
  "title": "Firstwork - Product Manager, Communications - Jobs",
  "companyName": "Firstwork",
  "jobBoard": "ashby"
 },
 {
  "url": "https://jobs.ashbyhq.com/Kombo/708c949d-8823-4d40-aa4d-762aa7b5dcea",
  "title": "Finance Operations Manager (Berlin)",
  "companyName": "Kombo",
  "jobBoard": "ashby"
 },
 {
  "url": "https://thales.wd3.myworkdayjobs.com/en-US/careers/job/Elancourt/Engineering-Delivery-Manager-co-ingnierie-systmes-Guerre-Electronique--F-H-_R0327920-1",
  "title": "Engineering Delivery Manager co-ingénierie systèmes Guerre Electronique (F/H)",
  "companyName": "Thales",
  "jobBoard": "workday"
 },
 {
  "url": "https://jobs.workable.com/view/ciSequbwjRDmBnguGcNXux/category-manager---procurement-in-athens-at-anglo-eastern-ship-management",
  "title": "Category Manager - Procurement",
  "companyName": "Anglo-Eastern Ship Management",
  "jobBoard": "workable"
 },
 {
  "url": "https://job-boards.greenhouse.io/embed/job_app?for=ensono&token=4760951005",
  "title": "Senior Project Manager, Automation & AI Transformation",
  "companyName": "Ensono",
  "jobBoard": "greenhouse"
 },
 {
  "url": "https://job-boards.greenhouse.io/embed/job_app?for=ensono&token=4759301005",
  "title": "Product Manager",
  "companyName": "Ensono",
  "jobBoard": "greenhouse"
 },
 {
  "url": "https://jobs.ashbyhq.com/alan/7797df12-0e5b-4684-aa4e-b469e72c8614",
  "title": "Workplace Experience - Facility Management",
  "companyName": "Alan",
  "jobBoard": "ashby"
 },
 {
  "url": "https://jobs.ashbyhq.com/alan/ff5f07d7-dee3-4d5c-88c2-9bd08e0f594a",
  "title": "Care Expert - France 🇫🇷",
  "companyName": "Alan",
  "jobBoard": "ashby"
 },
 {
  "url": "https://job-boards.greenhouse.io/infuse/jobs/4761258005",
  "title": "Middle Project Manager (Remote, Contract)",
  "companyName": "INFUSE",
  "jobBoard": "greenhouse"
 },
 {
  "url": "https://job-boards.greenhouse.io/embed/job_app?for=nebius&token=5059908101",
  "title": "Technical Project Manager (Major Maintenances)",
  "companyName": "Nebius",
  "jobBoard": "greenhouse"
 },
 {
  "url": "https://job-boards.greenhouse.io/embed/job_app?for=nebius&token=5060187101",
  "title": "Construction Project Manager",
  "companyName": "Nebius",
  "jobBoard": "greenhouse"
 },
 {
  "url": "https://job-boards.greenhouse.io/platformscience/jobs/8226744003",
  "title": "Project Manager Fleethours",
  "companyName": "Platform Science",
  "jobBoard": "greenhouse"
 },
 {
  "url": "https://job-boards.greenhouse.io/infuse/jobs/4761255005",
  "title": "Middle Project Manager (Remote, Contract)",
  "companyName": "INFUSE",
  "jobBoard": "greenhouse"
 },
 {
  "url": "https://job-boards.greenhouse.io/infuse/jobs/4761236005",
  "title": "Middle Project Manager (Remote, Contract)",
  "companyName": "INFUSE",
  "jobBoard": "greenhouse"
 },
 {
  "url": "https://job-boards.greenhouse.io/infuse/jobs/4761267005",
  "title": "Middle Project Manager (Remote, Contract)",
  "companyName": "INFUSE",
  "jobBoard": "greenhouse"
 },
 {
  "url": "https://thales.wd3.myworkdayjobs.com/en-US/careers/job/Elancourt/PMO-Data-Management-F-H_R0341645-2",
  "title": "PMO Data Management F/H",
  "companyName": "Thales",
  "jobBoard": "workday"
 },
 {
  "url": "https://thales.wd3.myworkdayjobs.com/en-US/Careers/job/Bordeaux/Engineering-Delivery-Manager--IPT-Leader--IAD68-ATR_R0350753",
  "title": "Engineering Delivery Manager (IPT Leader) IAD68 ATR",
  "companyName": "Thales",
  "jobBoard": "workday"
 },
 {
  "url": "https://thales.wd3.myworkdayjobs.com/en-US/Careers/job/Meudon/Expert-Applications-Copilot-et-IA-Gnrative-F-H_R0335153-1",
  "title": "Lead AI Engineer  F/H",
  "companyName": "Thales",
  "jobBoard": "workday"
 },
 {
  "url": "https://thales.wd3.myworkdayjobs.com/en-US/Careers/job/Elancourt/Program-Manager-H-F_R0350354-1",
  "title": "Program Manager H/F",
  "companyName": "Thales",
  "jobBoard": "workday"
 },
 {
  "url": "https://thales.wd3.myworkdayjobs.com/en-US/Careers/job/Toulouse/Program-Manager-Ple-Aronautique--H-F-_R0350835-1",
  "title": "Program Manager Pôle Aéronautique (H/F)",
  "companyName": "Thales",
  "jobBoard": "workday"
 },
 {
  "url": "https://thales.wd3.myworkdayjobs.com/en-US/Careers/job/Toulouse/Program-Manager-domaine-spatial-H-F_R0342536-1",
  "title": "Program Manager domaine spatial H/F",
  "companyName": "Thales",
  "jobBoard": "workday"
 },
 {
  "url": "https://thales.wd3.myworkdayjobs.com/en-US/Careers/job/Pao-de-Arcos---Q45/Supplier-Risk-Management-Assistant--French-_R0349751",
  "title": "Supplier Risk Management Assistant (French)",
  "companyName": "Thales",
  "jobBoard": "workday"
 },
 {
  "url": "https://thales.wd3.myworkdayjobs.com/en-US/Careers/job/Vlizy-Villacoublay/Platform-SDK---InnerSource-Product-Owner-F-H_R0350692-1",
  "title": "Platform SDK & InnerSource Product Owner F/H",
  "companyName": "Thales",
  "jobBoard": "workday"
 }
];
  let busy = false;
  async function go(sessionId) {
    if (busy || !sessionId || !g.lazyRecordApplied) return;
    busy = true;
    try {
      const r = await chrome.storage.local.get(DONE);
      const done = new Set((r && r[DONE] && r[DONE].urls) || []);
      if (r && r[DONE] && r[DONE].all) return;
      let saved = 0;
      for (const j of JOBS) {
        if (done.has(j.url)) continue;
        const ok = await new Promise((res) => {
          // lazyRecordApplied schedules its own save; wait for it.
          const p = g.lazyRecordApplied(j, false, { now: true, sessionId, onDone: res });
          if (!p) setTimeout(() => res(null), 4000);
        });
        if (ok) { done.add(j.url); saved++; }
        await new Promise((res) => setTimeout(res, 800));
      }
      await chrome.storage.local.set({ [DONE]: { urls: Array.from(done), all: done.size >= JOBS.length, at: Date.now() } });
      if (g.LazyDebug) g.LazyDebug.log("run", "info", "Saved on your dashboard " + saved + " applied jobs of the 7-8 Dec run that had been missed (" + done.size + " of " + JOBS.length + " done)");
    } catch (e) {} finally { busy = false; }
  }
  try {
    chrome.storage.onChanged.addListener((ch, area) => {
      if (area === "local" && ch.applicationSessionId && ch.applicationSessionId.newValue) { const sid = ch.applicationSessionId.newValue; setTimeout(() => go(sid), 8000); }
    });
  } catch (e) {}
  g.__lazyBackfill = { go, JOBS };
})();
