import { cache } from "react";
import { supabase } from "./supabase";
import { refusal, type Kind, type Status } from "./words";

export interface Author {
  id: string;
  name: string;
  is_owner: boolean;
}
export interface Row {
  id: number;
  kind: Kind;
  title: string;
  status: Status;
  votes: number;
  comments: number;
  answered: boolean;
  hidden: boolean;
  author: string | null;
  voted: boolean;
  created_at: string;
}
export interface Comment {
  id: number;
  body: string;
  hidden: boolean;
  edited: boolean;
  created_at: string;
  author: Author | null;
}
export interface Post extends Comment {
  kind: Kind;
  title: string;
  app_version: string | null;
  status: Status;
  status_note: string | null;
  votes: number;
  removed: boolean;
  voted: boolean;
  original: { id: number; title: string } | null;
  comments: Comment[];
}
/** `name` is null for someone who has signed in but not chosen a name yet. */
export interface Me {
  id: string;
  name: string | null;
  is_owner: boolean;
  blocked: boolean;
}

/** The database said no, for a reason a person can read. Anything else is a fault and is thrown as it is. */
export class Refused extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export async function call<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await (await supabase()).rpc(name, args);
  if (!error) return data as T;
  const words = refusal(error.message);
  if (words) throw new Refused(error.message, words);
  // A Visitor may not call the functions that write.
  if (error.code === "42501") throw new Refused("signed_out", refusal("signed_out")!);
  throw new Error(`${name}: ${error.message}`);
}

/** Null for a Visitor. */
export const me = cache(async (): Promise<Me | null> => {
  const { data } = await (await supabase()).auth.getClaims();
  if (!data) return null;
  const [member] = await call<Me[]>("me");
  return member ?? { id: data.claims.sub, name: null, is_owner: false, blocked: false };
});

export const readPost = cache((id: number) => call<Post | null>("read_post", { p_id: id }));
