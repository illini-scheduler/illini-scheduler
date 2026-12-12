"use client";
import { AddTaken } from "./AddTaken";
import { MyCourseList } from "./MyCourses";
import { Step } from "./shared";
import type { Check } from "./useChecklist";

export function TakenStep({ c }: { c: Check }) {
  const { st, index, apTable, apError, ibTable, ibError, testTable, testError, update, apYear, ibYear, apSum, ibSum, testYear, testSum, estimated, apReady, deg } = c;
  return (
        <Step n={2} title="What you've taken">
          <div className="grid grid-cols-1 gap-x-8 gap-y-6 lg:grid-cols-[26rem_minmax(0,1fr)]">
            <AddTaken
              st={st}
              update={update}
              deg={deg}
              index={index}
              apTable={apTable}
              ibTable={ibTable}
              testTable={testTable}
              tableError={apError || ibError || testError}
              estimated={estimated}
            />
            <MyCourseList
              st={st}
              update={update}
              deg={deg}
              index={index}
              exams={apReady && apYear ? { year: apYear, sum: apSum, ibYear, ibSum, ibLoaded: !!ibTable, testYear, testSum } : null}
            />
          </div>
        </Step>
  );
}
