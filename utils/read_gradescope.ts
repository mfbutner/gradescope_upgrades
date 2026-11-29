/**
 * Read-only helpers for Gradescope: which page you're on, which group is
 * being graded, and what groups exist for a question. Nothing here changes
 * anything on the server. Requests that change data live in gradescope-write.ts.
 *
 * Please note that functions at the bottom with @internal are private helpers.
 */

// ---------------------------------------------------------------------------
// Public API (exported)
// ---------------------------------------------------------------------------

/**
 * A group as shown to the user (name) and as the server knows it (id).
 */
type GroupInfo = { id: string; name: string };

/**
 * Checks whether the current page is a single group's page.
 *
 * The trailing group id in the URL is what separates it from the overview
 * page.
 *
 * @returns `true` on `/courses/<id>/questions/<id>/answer_groups/<groupId>`,
 *   `false` on the overview page (`.../answer_groups`) and everywhere else.
 */
function isGroupPage(): boolean {
  return /^\/courses\/\d+\/questions\/\d+\/answer_groups\/\d+\/?$/.test(location.pathname);
}

/**
 * Checks whether the current page is a grading page opened in group mode.
 *
 * The path and the `?group_mode=true` query are checked separately, because
 * `location.pathname` doesn't include the query string.
 *
 * @returns `true` on `/courses/<id>/questions/<id>/submissions/<id>/grade`
 *   with `group_mode=true`, `false` otherwise.
 */
function isGradePage(): boolean {
  const pathOk = /^\/courses\/\d+\/questions\/\d+\/submissions\/\d+\/grade\/?$/.test(
    location.pathname
  );
  const groupMode = new URLSearchParams(location.search).get('group_mode') === 'true';
  return pathOk && groupMode;
}

/**
 * Reads the group currently being graded from the "You are grading Group
 * <name>" link on the grading page. It looks the link up itself, so it needs
 * no arguments.
 *
 * The id is a number string, or `'ungrouped'` for a submission that isn't in
 * a group yet.
 *
 * @returns The group's id and name (e.g. `{ id: '1737660370', name: 'Blank' }`),
 *   or `null` if the link isn't on the page yet or has no id. React renders
 *   late, so callers should expect `null` at first and try again.
 */
function getCurrentGroup(): { id: string; name: string } | null {
  const link = document.querySelector<HTMLAnchorElement>(
    '.submissionGraderViewer--groupModeFrame a[href*="/answer_groups/"]'
  );
  if (!link) {
    return null;
  }
  const id = link.getAttribute('href')?.match(/\/answer_groups\/(\d+|ungrouped)/)?.[1];
  if (!id) {
    return null;
  }
  // The link's spans nest like <span><i/><span> Group <span>Blank</span></span></span>,
  // so the last span in document order is the one holding just the name.
  const spans = link.querySelectorAll('span');
  const name =
    spans[spans.length - 1]?.textContent?.trim() ||
    link.textContent?.trim().replace(/^Group\s+/, '') ||
    '';
  return { id, name };
}

/**
 * Gets all answer groups (id and name) for the current question, fetching
 * only once and reusing the result.
 *
 * Prefer this in anything the MutationObserver triggers, since that runs
 * constantly. If the request fails, it returns `[]` and clears the cache so
 * the next call retries.
 *
 * Note: the cache lasts until the page reloads, so groups created later
 * won't appear until then.
 *
 * @returns A promise of the groups.
 */
function getGroupsCached(): Promise<GroupInfo[]> {
  groupsPromise ??= getGroups().catch((err) => {
    console.warn('Failed to load groups:', err);
    groupsPromise = null; // allow a retry next time
    return [];
  });
  return groupsPromise;
}

/**
 * Reads the course and question ids from the current URL.
 *
 * @returns `{ courseId, questionId }` on any `/courses/<id>/questions/<id>/...`
 *   page, or `null` elsewhere.
 *
 * @example
 * // On /courses/1427172/questions/78291463/answer_groups
 * getQuestionIds(); // { courseId: '1427172', questionId: '78291463' }
 */
function getQuestionIds(): { courseId: string; questionId: string } | null {
  const m = location.pathname.match(/^\/courses\/(\d+)\/questions\/(\d+)/);
  if (!m) return null;
  const [, courseId, questionId] = m;
  if (!courseId || !questionId) return null;
  return { courseId, questionId };
}

/**
 * Reads the submission id from a grade page URL.
 *
 * @returns The id from `/courses/<id>/questions/<id>/submissions/<id>/grade`,
 *   or `null` on any other page.
 */
function getSubmissionId(): string | null {
  return (
    location.pathname.match(/^\/courses\/\d+\/questions\/\d+\/submissions\/(\d+)\/grade/)?.[1] ??
    null
  );
}

// ID for the URL to move stuff to ungrouped
const UNGROUPED_ID = 'ungrouped';

// ---------------------------------------------------------------------------
// Internal helpers (not exported)
// ---------------------------------------------------------------------------

/**
 * A group as found in Gradescope's embedded page data.
 *
 * @internal Used only by {@link collectGroups} and {@link parseGroupsFromProps}.
 */
type RawGroup = { id: number; title: string; internalTitle: string; hidden: boolean };

/**
 * Holds the in-flight or finished request so it's only made once.
 *
 * @internal State for {@link getGroupsCached}.
 */
let groupsPromise: Promise<GroupInfo[]> | null = null;

/**
 * Gets all answer groups for the current question by fetching the overview
 * page and reading the data it embeds. The live DOM can't be used because the
 * group cards don't expose their ids.
 *
 * @internal Helper for {@link getGroupsCached}. Not exported on purpose,
 *   so callers can't bypass the cache and refetch on every DOM change.
 *
 * @returns The groups, or an empty array if the URL isn't a question page or
 *   the request fails.
 */
async function getGroups(): Promise<GroupInfo[]> {
  const ids = getQuestionIds();
  if (!ids) {
    return [];
  }

  const res = await fetch(`/courses/${ids.courseId}/questions/${ids.questionId}/answer_groups`, {
    credentials: 'same-origin',
  });
  if (!res.ok) {
    console.warn('Could not load the answer groups page:', res.status);
    return [];
  }

  const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
  // The cards are rendered client-side, so read the JSON the page embeds.
  const groups = parseGroupsFromProps(doc);
  if (groups.length === 0) {
    console.warn('No groups found in the fetched page data.');
  }
  return groups;
}

/**
 * Reads groups from the JSON that the groups page embeds in element
 * attributes. Use this on HTML you fetched, since its cards aren't rendered.
 *
 * Skips hidden groups, groups with no title, and Gradescope's auto-made
 * clusters of ungrouped answers (those have OCR text in `internal_title`,
 * while groups you named leave it empty).
 *
 * @internal Helper for {@link getGroups}.
 *
 * @param doc - A document parsed from the answer-groups page HTML. The parser
 *   decodes the `&quot;` entities when attributes are read, so the JSON
 *   parses normally.
 * @returns The id and title of the groups you created.
 */
function parseGroupsFromProps(doc: Document): GroupInfo[] {
  const found = new Map<number, RawGroup>();

  doc.querySelectorAll('*').forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      const v = attr.value;
      if (v.length < 2 || (v[0] !== '{' && v[0] !== '[')) {
        continue;
      }
      try {
        collectGroups(JSON.parse(v), found);
      } catch {
        // Not JSON; ignore.
      }
    }
  });

  return Array.from(found.values())
    .filter((g) => !g.hidden && g.title.trim().length > 0 && g.internalTitle.trim() === '')
    .map((g) => ({ id: String(g.id), name: g.title.trim() }));
}

/**
 * Walks parsed JSON and collects every answer-group object into `out`.
 *
 * An object counts as an answer group if it has a numeric `id`, a string
 * `title`, and both `question_id` and `internal_title` keys. Nested arrays
 * and objects are searched too.
 *
 * @internal Helper for {@link parseGroupsFromProps}.
 *
 * @param node - Any parsed JSON value.
 * @param out - Map to add groups to, keyed by group id (so duplicates collapse).
 */
function collectGroups(node: unknown, out: Map<number, RawGroup>) {
  if (Array.isArray(node)) {
    node.forEach((n) => collectGroups(n, out));
    return;
  }
  if (node && typeof node === 'object') {
    const o = node as Record<string, unknown>;
    if (
      typeof o.id === 'number' &&
      typeof o.title === 'string' &&
      'question_id' in o &&
      'internal_title' in o
    ) {
      out.set(o.id, {
        id: o.id,
        title: o.title,
        // null or "" on groups you made; holds the OCR text on auto-made clusters.
        internalTitle: typeof o.internal_title === 'string' ? o.internal_title : '',
        hidden: o.hidden === true,
      });
    }
    Object.values(o).forEach((v) => collectGroups(v, out));
  }
}

export {
  isGroupPage,
  isGradePage,
  getCurrentGroup,
  getGroupsCached,
  getQuestionIds,
  getSubmissionId,
  UNGROUPED_ID,
};
export type { GroupInfo };