import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AddComment } from "../../../components/board/AddComment";
import { By, StatusBadge, When } from "../../../components/board/Badge";
import { Item } from "../../../components/board/Item";
import { OwnerTools } from "../../../components/board/OwnerTools";
import { SignIn } from "../../../components/board/SignIn";
import { Text } from "../../../components/board/Text";
import { Vote } from "../../../components/board/Vote";
import { me, readPost } from "../../../lib/board";
import { KINDS } from "../../../lib/words";

type Props = { params: Promise<{ id: string }> };

const load = async ({ params }: Props) => {
  const { id } = await params;
  return (/^[1-9]\d{0,14}$/.test(id) && (await readPost(Number(id)))) || notFound();
};

export async function generateMetadata(props: Props): Promise<Metadata> {
  const post = await load(props);
  return { title: post.title, description: post.body.slice(0, 160) || undefined, robots: post.removed || post.original ? { index: false } : undefined };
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
        <Vote id={post.id} votes={post.votes} voted={post.voted} member={!!who} still={post.removed || !!post.original || post.hidden} />
        <div className="post-main">
          <h1>{post.title}</h1>
          <p className="meta">
            <StatusBadge status={post.status} kind={post.kind} />
            <span>{KINDS[post.kind]}</span>
            {!post.removed && <By author={post.author} />}
            <span>
              <When at={post.created_at} />
              {post.edited && ", đã sửa"}
            </span>
            {post.app_version && <span>Torii {post.app_version}</span>}
          </p>
          {post.original && (
            <p className="note">
              Bài này trùng với <Link href={`/gop-y/${post.original.id}`}>{post.original.title}</Link>. Bình chọn đã được cộng sang bài đó.
            </p>
          )}
          {post.status_note && (
            <div className="note">
              <b>Lời nhắn từ người làm Torii</b>
              <Text>{post.status_note}</Text>
            </div>
          )}
          {post.removed ? (
            <p className="muted">Người viết đã xoá bài này. Bình luận vẫn được giữ lại.</p>
          ) : (
            <Item key={`${post.title}${post.body}`} what="post" id={post.id} author={post.author} title={post.title} body={post.body} hidden={post.hidden} mine={mine(post.author)} owner={owner}>
              {post.body && <Text>{post.body}</Text>}
            </Item>
          )}
          {owner && !post.removed && <OwnerTools key={`${post.status}${post.original?.id}`} post={post} />}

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
            {who?.blocked ? (
              <p className="muted">Tài khoản của bạn đã bị chặn đăng bài.</p>
            ) : who?.name ? (
              <AddComment post={post.id} />
            ) : who ? (
              <Link className="btn btn-quiet" href={`/gop-y/tai-khoan?next=/gop-y/${post.id}`}>
                Chọn tên hiển thị để bình luận
              </Link>
            ) : (
              <SignIn next={`/gop-y/${post.id}`}>Đăng nhập bằng Google để bình luận</SignIn>
            )}
          </section>
        </div>
      </article>
    </div>
  );
}
