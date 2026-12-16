// Reuseable function for working with gradescope

/**
 * Helpers that change data on Gradescope (requests that write to the server).
 * Reading ids, pages and groups lives in gradescope-read.ts.
 *
 * Please note that functions at the bottom with @internal are private helpers.
 */

// ---------------------------------------------------------------------------
// Public API (exported)
// ---------------------------------------------------------------------------

/**
 * Takes a submission out of its group (back to ungrouped).
 *
 * @param submissionId - Question submission id.
 * @throws If not on a question page, the CSRF token is missing, or the server
 *   answers with a non-2xx status.
 */
async function ungroupSubmission(submissionId: string): Promise<void> {
  const ids = getQuestionIds();
  if (!ids) {
    throw new Error('Not on a question page.');
  }
  const csrf = getCsrfToken();
  if (!csrf) {
    throw new Error('CSRF token not found on this page.');
  }

  const res = await fetch(
    `/courses/${ids.courseId}/questions/${ids.questionId}/submissions/${submissionId}/answer_group_membership`,
    {
      method: 'PATCH',
      credentials: 'same-origin',
      headers: {
        accept: 'application/json, text/javascript, */*; q=0.01',
        'content-type': 'application/json',
        'x-csrf-token': csrf,
        'x-requested-with': 'XMLHttpRequest',
      },
      body: JSON.stringify({ answer_group_id: null }),
    }
  );
  if (!res.ok) {
    throw new Error(`Ungroup failed: ${res.status}`);
  }
}

/**
 * Moves submissions into an existing answer group.
 *
 * Page-agnostic: it only knows the request. The per-page wrappers (such as
 * {@link moveGradedSubmission}) work out which ids to pass.
 *
 * @param submissionIds - Question submission ids to move.
 * @param toGroupId - Numeric id of the destination group (as a string).
 * @throws If not on a question page, the CSRF token is missing, or the server
 *   answers with a non-2xx status.
 */
async function moveSubmissions(submissionIds: string[], toGroupId: string): Promise<void> {
  const ids = getQuestionIds();
  if (!ids) {
    throw new Error('Not on a question page.');
  }
  // Read fresh on every call; the token can change during a session.
  const csrf = getCsrfToken();
  if (!csrf) {
    throw new Error('CSRF token not found on this page.');
  }

  const res = await fetch(
    `/courses/${ids.courseId}/questions/${ids.questionId}/answer_group_memberships/many`,
    {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        accept: 'application/json, text/javascript, */*; q=0.01',
        'content-type': 'application/json',
        'x-csrf-token': csrf,
        'x-requested-with': 'XMLHttpRequest',
      },
      body: JSON.stringify({
        answer_group_id: Number(toGroupId),
        submission_ids: submissionIds.map(Number),
      }),
    }
  );
  if (!res.ok) {
    throw new Error(`Move failed: ${res.status}`);
  }
}

/**
 * Grade page wrapper: moves the submission being graded (or an explicit one)
 * into a group. Does nothing if it's already in that group.
 *
 * @param toGroupId - Numeric id of the destination group (as a string).
 * @param submissionId - Defaults to the submission in the page URL.
 * @throws If no submission id can be found, or {@link moveSubmissions} fails.
 */
async function moveGradedSubmission(
  toGroupId: string,
  submissionId: string | null = getSubmissionId()
): Promise<void> {
  if (!submissionId) {
    throw new Error('Not on a grade page.');
  }
  if (getCurrentGroup()?.id === toGroupId) {
    return; // already there
  }
  if (toGroupId === UNGROUPED_ID) {
    await ungroupSubmission(submissionId);
    return;
  }
  await moveSubmissions([submissionId], toGroupId);
}

// ---------------------------------------------------------------------------
// Internal helpers (not exported)
// ---------------------------------------------------------------------------

/**
 * Reads the CSRF token Gradescope puts in the page head.
 *
 * @internal Helper for {@link moveSubmissions}.
 *
 * @returns The token, or `null` if the meta tag is missing.
 */
function getCsrfToken(): string | null {
  return document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')?.content ?? null;
}

export { moveSubmissions, ungroupSubmission, moveGradedSubmission };