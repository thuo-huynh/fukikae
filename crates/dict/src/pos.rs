//! JMdict's part-of-speech labels in the words Vietnamese learners of Japanese use.

/// The Vietnamese for one of JMdict's labels, or the label itself when it is not known.
pub fn vietnamese(label: &str) -> String {
    let vi = match label {
        "noun (common) (futsuumeishi)" => "danh từ",
        "noun or participle which takes the aux. verb suru" => "danh từ đi với する",
        "nouns which may take the genitive case particle 'no'" => "danh từ đi với の",
        "noun, used as a suffix" => "danh từ làm hậu tố",
        "noun, used as a prefix" => "danh từ làm tiền tố",
        "noun or verb acting prenominally" => "đứng trước danh từ",
        "adjectival nouns or quasi-adjectives (keiyodoshi)" => "tính từ đuôi な",
        "adjective (keiyoushi)" | "adjective (keiyoushi) - yoi/ii class" => "tính từ đuôi い",
        "'taru' adjective" => "tính từ đuôi たる",
        "pre-noun adjectival (rentaishi)" => "liên thể từ",
        "transitive verb" => "tha động từ",
        "intransitive verb" => "tự động từ",
        "Ichidan verb" | "Ichidan verb - kureru special class" | "Ichidan verb - zuru verb (alternative form of -jiru verbs)" => "động từ nhóm 2",
        "suru verb - included" | "suru verb - special class" | "Kuru verb - special class" => "động từ nhóm 3",
        "adverb (fukushi)" => "phó từ",
        "adverb taking the 'to' particle" => "phó từ đi với と",
        "auxiliary verb" => "trợ động từ",
        "auxiliary" => "trợ từ phụ",
        "auxiliary adjective" => "tính từ phụ trợ",
        "expressions (phrases, clauses, etc.)" => "cụm từ",
        "interjection (kandoushi)" => "thán từ",
        "pronoun" => "đại từ",
        "particle" => "trợ từ",
        "conjunction" => "liên từ",
        "counter" => "từ đếm",
        "numeric" => "số từ",
        "prefix" => "tiền tố",
        "suffix" => "hậu tố",
        "copula" => "hệ từ (です, だ)",
        "unclassified" => "chưa phân loại",
        "verb unspecified" => "động từ",
        _ if label.starts_with("Godan verb") => "động từ nhóm 1",
        _ if label.ends_with("(archaic)") && label.contains("verb") => "động từ cổ",
        _ if label.contains("archaic") => "tính từ cổ",
        "su verb - precursor to the modern suru" | "irregular nu verb" | "irregular ru verb, plain form ends with -ri" => "động từ cổ",
        _ => label,
    };
    vi.into()
}
