import type { ParsedArticle, TaskStatus } from "../types.js";

type ExistingTaskRepo = {
  create: (input: {
    sourceUrl: string;
    normalizedUrl: string;
    requestedBy: string;
  }) => { id: string };
  update: (input: {
    id: string;
    status: TaskStatus;
    title?: string | null;
    accountName?: string | null;
    author?: string | null;
    publishTime?: string | null;
    feishuDocId?: string | null;
    feishuDocUrl?: string | null;
    errorCode?: string | null;
    errorMessage?: string | null;
  }) => void;
  findSuccessfulByNormalizedUrl: (
    url: string
  ) => { feishuDocUrl: string | null } | null;
};

type FetchFn = (url: string) => Promise<ParsedArticle>;
type WriteFn = (
  article: ParsedArticle
) => Promise<{ docId: string; docUrl: string }>;
type ReplyFn = (message: string) => Promise<void>;

export function createTaskService(
  repo: ExistingTaskRepo,
  fetchArticle: FetchFn,
  writeDoc: WriteFn,
  reply: ReplyFn
) {
  return {
    async archiveLink(normalizedUrl: string, requestedBy: string) {
      const existing = repo.findSuccessfulByNormalizedUrl(normalizedUrl);

      if (existing?.feishuDocUrl) {
        await reply(`Already archived: ${existing.feishuDocUrl}`);
        return { status: "success" as const, docUrl: existing.feishuDocUrl };
      }

      const task = repo.create({
        sourceUrl: normalizedUrl,
        normalizedUrl,
        requestedBy
      });

      try {
        repo.update({
          id: task.id,
          status: "fetching"
        });

        const article = await fetchArticle(normalizedUrl);

        repo.update({
          id: task.id,
          status: "writing",
          title: article.title,
          accountName: article.accountName,
          author: article.author,
          publishTime: article.publishTime
        });

        const doc = await writeDoc(article);

        repo.update({
          id: task.id,
          status: "success",
          feishuDocId: doc.docId,
          feishuDocUrl: doc.docUrl
        });

        await reply(`Archive complete: ${doc.docUrl}`);
        return { status: "success" as const, docUrl: doc.docUrl };
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unknown error";

        repo.update({
          id: task.id,
          status: "failed_retryable",
          errorCode: "archive_failed",
          errorMessage: message
        });

        await reply(`Archive failed: ${message}`);
        return { status: "failed_retryable" as const, error: message };
      }
    }
  };
}
