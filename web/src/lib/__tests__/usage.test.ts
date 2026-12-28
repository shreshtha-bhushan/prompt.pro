import {it} from "node:test";
import assert from "node:assert/strict";
import {summarize} from "../usage.ts";

it("uses seven UTC buckets through today and separates prior-period credits across a leap day",()=>{
  const report = summarize({today:"2024-03-01",activity:[],sites:[],charges:[
    {day:"2024-02-23",mode:"quick",credits:1,runs:1},
    {day:"2024-02-24",mode:"advanced",credits:5,runs:1},
    {day:"2024-02-29",mode:"max",credits:10,runs:1},
  ]},7);
  assert.equal(report.activitySeries.length,7);
  assert.equal(report.activitySeries[0].date,"2024-02-24");
  assert.equal(report.calculatedCreditsUsed,15);
  assert.equal(report.prevCreditsUsed,1);
  assert.equal(report.modeCounts.quick,0);
});
