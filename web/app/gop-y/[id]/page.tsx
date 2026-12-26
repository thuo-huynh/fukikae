import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AddComment } from "../../../components/board/AddComment";
import { By, StatusBadge, When } from "../../../components/board/Badge";
import { Item } from "../../../components/board/Item";
import { OwnerTools } from "../../../components/board/OwnerTools";
import { Text } from "../../../components/board/Text";
import { Vote } from "../../../components/board/Vote";
import { me, readPost } from "../../../lib/board";
import { boardPreview } from "../../../lib/preview";

type Props = { params: Promise<{ id: string }> };

const load = async ({ params }: Props) => {
  const { id } = await params;
  return (/^[1-9]\d{0,14}$/.test(id) && (await readPost(Number(id)))) || notFound();
};

export async function generateMetadata(props: Props): Promise<Metadata> {
  const post = await load(props);
  const description = post.body.slice(0, 160) || "Một góp ý cho Torii. Bình chọn hoặc bình luận, không cần đăng nhập.";
  return { title: post.title, description, robots: post.removed ? { index: false } : undefined, openGraph: boardPreview(post.title, description, `/gop-y/${post.id}`) };
}

export default async function PostPage(props: Props) {
  const post = await load(props);
  const who = await me();
  const owner = !!who?.is_owner;
  const mine = (a: { id: string } | null) => !!who && a?.id === who.id;
  return (
    <div className="post-page">
      <Link className="back" href="/gop-y">
        Tất cả góp ý
      </Link>
      <article className="post">
        <Vote id={post.id} votes={post.votes} voted={post.voted} still={post.removed || post.hidden} />
        <div className="post-main">
          <h1>{post.title}</h1>
          <p className="meta">
            <StatusBadge status={post.status} />
            {!post.removed && <By author={post.author} />}
            <span>
              <When at={post.created_at} />
              {post.edited && ", đã sửa"}
            </span>
            {post.app_version && <span>Torii {post.app_version}</span>}
          </p>
          {post.removed ? (
            <p className="muted">Người viết đã xoá bài này. Bình luận vẫn được giữ lại.</p>
          ) : (
            <Item key={`${post.title}${post.body}`} what="post" id={post.id} author={post.author} title={post.title} body={post.body} hidden={post.hidden} mine={mine(post.author)} owner={owner}>
              {post.body && <Text>{post.body}</Text>}
            </Item>
          )}
          {owner && !post.removed && <OwnerTools key={post.status} post={post} />}

          <section className="comments" aria-labelledby="binh-luan">
            <h2 id="binh-luan">{post.comments.length ? `${post.comments.length} bình luận` : "Chưa có bình luận"}</h2>
            <ol>
              {post.comments.map((c) => (
                <li key={c.id} id={`bl-${c.id}`} className={c.author?.is_owner ? "from-owner" : undefined}>
                  <p className="meta">
                    <By author={c.author} />
                    <span>
                      <When at={c.created_at} />
                      {c.edited && ", đã sửa"}
                    </span>
                  </p>
                  <Item what="comment" id={c.id} author={c.author} body={c.body} hidden={c.hidden} mine={mine(c.author)} owner={owner}>
                    <Text>{c.body}</Text>
                  </Item>
                </li>
              ))}
            </ol>
            {who?.blocked ? <p className="muted">Bạn đã bị chặn đăng bài.</p> : !post.hidden && <AddComment post={post.id} name={who?.name ?? null} />}
          </section>
        </div>
      </article>
    </div>
  );
}
