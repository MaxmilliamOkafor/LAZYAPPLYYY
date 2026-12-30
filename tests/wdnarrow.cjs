// Max, 30 Dec 2026: with three windows side by side Workday writes "current step 2 of 6" and leaves the name
// "My Experience" out. 20 jobs: the jobs and schools of the profile were never filled. The same application as
// wdpace.cjs, with nameless steps. Usage: node tests/wdnarrow.cjs <ext>
process.env.NARROW = '1'; process.env.SLOW = process.env.SLOW || '1500';
require('./wdpace.cjs');
