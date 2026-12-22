import * as assert from "node:assert";
import { describe, it } from "vitest";
import { languages } from "../src/languages.js";
import { CommentScanner } from "../src/scanner.js";

const scanner = new CommentScanner(languages);
const commentsOf = (language: string, text: string) =>
    scanner
        .scan(text, languages[language])
        .map(({ contentStart, contentEnd }) => text.slice(contentStart, contentEnd).trim());

/**
 * Source code of each language, and the comments in it.
 * The code has literals that look like comments.
 */
const samples: Record<string, [code: string, comments: string[]][]> = {
    abap: [["* full line\nWRITE 'a \" b'. \" inline\n", ["full line", "inline"]]],
    ada: [['Put ("-- no"); -- yes\nC := \'"\'; -- quote\n', ["yes", "quote"]]],
    assembly: [["/* block */\nmov r0, #1 // line\n", ["block", "line"]]],
    nasm: [["mov al, ';' ; yes\n", ["yes"]]],
    awk: [['{ print "# no" } # yes\n', ["yes"]]],
    batch: [["REM one\n@rem two\n:: three\necho rem no\nremote\n", ["one", "two", "three"]]],
    c: [['char *s = "/* no */"; // line\nchar c = \'"\'; /* a\n b */\n', ["line", "a\n b"]]],
    clojure: [['(def a "; no") ; yes\n(def c \\;) ;; char\n', ["yes", "; char"]]],
    cmake: [['set(A "# no") # yes\n#[[ block\n# in ]]\nset(B [=[ # no ]=])\n', ["yes", "block\n# in"]]],
    cobol: [['000100* full line\n000200 DISPLAY "*> no". *> inline\n', ["full line", "inline"]]],
    coffeescript: [['a = "# no #{b} " # yes\n###\nblock\n###\nc = /#/\n', ["yes", "block"]]],
    cpp: [['auto s = R"x(// no )" )x"; // yes\nint n = 1\'000; /* block */\n', ["yes", "block"]]],
    crystal: [['a = "# no #{b}" # yes\n', ["yes"]]],
    csharp: [
        [
            'var a = @"C:\\"; // one\nvar b = $"{x /* two */}//"; /// <summary>three</summary>\nvar c = """ // no """;\n',
            ["one", "two", "/ <summary>three</summary>"]
        ]
    ],
    css: [["a { background: url(//example.com/a.png); } /* yes */\n", ["yes"]]],
    d: [["/+ a /+ nested +/ b +/\nauto s = `// no`; // yes\n", ["a /+ nested +/ b", "yes"]]],
    dart: [["var a = '// no ${f('}')} '; // yes\nvar b = r'\\'; /* block */\n", ["yes", "block"]]],
    dockerfile: [["# yes\nRUN echo '#' # no\n", ["yes"]]],
    elixir: [['@doc """\ndocument\n"""\na = "# no #{b}" # yes\n', ["document", "yes"]]],
    elm: [['a = "-- no" -- yes\n{- a {- b -} c -}\n', ["yes", "a {- b -} c"]]],
    erlang: [['A = "% no", % yes\nB = $%, % char\n', ["yes", "char"]]],
    fortran: [['print *, "! no" ! yes\n', ["yes"]]],
    "fortran-fixed": [["C comment\n      A = 1 ! yes\n", ["comment", "yes"]]],
    foxpro: [["* full line\nx = 2 * 3 && inline\n", ["full line", "inline"]]],
    fsharp: [['let a = "// no" // yes\n(* a (* b *) c *)\nlet (*) = 1\n', ["yes", "a (* b *) c"]]],
    gdscript: [['var a = "# no" # yes\n', ["yes"]]],
    go: [["a := `// no\n` // yes\n/* block */\n", ["yes", "block"]]],
    graphql: [['"""\ndescription\n"""\ntype A { a: Int } # yes\n', ["description", "yes"]]],
    groovy: [["def a = '// no' // yes\ndef b = \"${x /* in */}//\"\n", ["yes", "in"]]],
    haskell: [['a = "-- no" -- yes\n{- a {- b -} c -}\nb = c --> d\n', ["yes", "a {- b -} c"]]],
    hcl: [['a = "# no ${b}" # one\n// two\n/* three */\n', ["one", "two", "three"]]],
    ini: [["; one\n# two\na = b # no\n", ["one", "two"]]],
    java: [['/** doc */\nString s = "// no"; // yes\nString t = """\n// no\n""";\n', ["* doc", "yes"]]],
    javascript: [
        [
            "const a = `// no ${b /* in */} // no`; // yes\nconst c = /\\/\\*/; /* block */\nconst d = a / b; // divide\n",
            ["in", "yes", "block", "divide"]
        ]
    ],
    json: [['{ "a": "// no" } // yes\n', ["yes"]]],
    jsonnet: [['{ a: "# no" } # one\n// two\n/* three */\n', ["one", "two", "three"]]],
    julia: [['a = "# no" # yes\n#= a #= b =# c =#\nb = a\' # transpose\n', ["yes", "a #= b =# c", "transpose"]]],
    kotlin: [['val a = "// no ${b /* in */}" // yes\n/* a /* b */ c */\n', ["in", "yes", "a /* b */ c"]]],
    less: [["// one\n@a: url(//example.com); /* two */\n", ["one", "two"]]],
    lisp: [['(a "; no") ; yes\n#| a #| b |# c |#\n(b #\\;) ; char\n', ["yes", "a #| b |# c", "char"]]],
    lua: [["a = [[ -- no ]] -- yes\n--[==[ block ]] ]==]\n", ["yes", "block ]]"]]],
    make: [["# yes\na: b # inline\n\techo '\\#'\n", ["yes", "inline"]]],
    matlab: [["a = 'it''s % no'; % yes\nb = a'; % transpose\n%{\nblock\n%}\n", ["yes", "transpose", "block"]]],
    nim: [['a = "# no" # yes\n#[ a #[ b ]# c ]#\n', ["yes", "a #[ b ]# c"]]],
    nix: [["a = ''\n # no ''${b} ${c /* in */}\n''; # yes\n", ["in", "yes"]]],
    "objective-c": [['NSString *s = @"// no"; // yes\n', ["yes"]]],
    ocaml: [['let a = "(* no *)" (* a (* b *) c *)\nlet b = \'"\' (* char *)\n', ["a (* b *) c", "char"]]],
    pascal: [["a := '{ no }'; { one }\n(* two *) // three\n{$MODE DELPHI}\n", ["one", "two", "three"]]],
    perl: [
        [
            "$a = '# no'; # yes\n$b = $#c; # length\n=pod\n\n# no\n\n=cut\ns/#/a/; # regexp\n",
            ["yes", "length", "regexp"]
        ]
    ],
    php: [["<p>// no</p>\n<?php $a = '# no'; # one\n// two ?> // no <?php /* three */\n", ["one", "two", "three"]]],
    powershell: [["$a = '# no' # yes\n<# block #>\n$b = @'\n# no\n'@\n", ["yes", "block"]]],
    prolog: [['a("% no"). % yes\nb(0\'%). /* block */\n', ["yes", "block"]]],
    protobuf: [['string a = 1 [b = "// no"]; // yes\n', ["yes"]]],
    purescript: [['a = "-- no" -- yes\n', ["yes"]]],
    python: [
        [
            'def f():\n    """docstring # in"""\n    a = "# no" # yes\n    b = """\n# no\n"""\n    c = f("""no""")\n',
            ["docstring # in", "yes"]
        ]
    ],
    r: [['a <- "# no" # yes\nb <- r"(# no " )" # raw\n', ["yes", "raw"]]],
    ruby: [
        [
            'a = "# no #{b}" # yes\n=begin\nblock\n=end\nc = <<~A\n  # no\nA\nd = 1 # last\n__END__\n# no\n',
            ["yes", "block", "last"]
        ]
    ],
    rust: [
        [
            'let a = r#"// no " "#; // yes\nfn f<\'a>(b: &\'a str) {} // lifetime\n/* a /* b */ c */\n',
            ["yes", "lifetime", "a /* b */ c"]
        ]
    ],
    sas: [["* one;\ndata a; /* two */ b = 2 * 3; run;\n", ["one", "two"]]],
    scala: [['val a = """// no""" // yes\n', ["yes"]]],
    scss: [["// one\na { b: url(//example.com) } /* two */\n", ["one", "two"]]],
    shell: [
        ["a='# no' # yes\necho ${#a} $# a#b\ncat <<EOF\n# no\nEOF\nb=\"$(c # d\n)\"\n# last\n", ["yes", "d", "last"]]
    ],
    solidity: [['string a = "// no"; // yes\n', ["yes"]]],
    sql: [["SELECT '-- no' -- yes\n/* block */\n", ["yes", "block"]]],
    svelte: [["<!-- html -->\n<script>\nconst a = '//'; // script\n</script>\n<p>// no</p>\n", ["html", "script"]]],
    swift: [['let a = #"// no " "# // yes\n/* a /* b */ c */\n', ["yes", "a /* b */ c"]]],
    tcl: [["# one\nset a #no ;# two\n", ["one", "two"]]],
    toml: [["a = '''\n# no\n''' # yes\n", ["yes"]]],
    typescript: [
        ["const a: string = '// no'; // yes\n", ["yes"]],
        ["<p><b>a</b> {/* in line */}</p>\n", ["in line"]],
        ["<p>\n  {/* yes */}\n  https://example.com\n</p>; // https://example.com\n", ["yes", "https://example.com"]]
    ],
    verilog: [["assign a = 8'hff; // yes\n/* block */\n", ["yes", "block"]]],
    vhdl: [["a <= '1'; -- yes\n", ["yes"]]],
    vim: [['" yes\nlet a = "no"\n', ["yes"]]],
    "visual-basic": [["a = \"' no\" ' yes\nREM remark\n", ["yes", "remark"]]],
    vue: [
        [
            "<!-- html -->\n<script setup>\n// script\n</script>\n<style>\n/* style */\n</style>\n<p>/* no */</p>\n",
            ["html", "script", "style"]
        ]
    ],
    wolfram: [['a = "(* no *)" (* a (* b *) c *)\n', ["a (* b *) c"]]],
    xml: [["<a><!-- yes --><![CDATA[<!-- no -->]]></a>\n", ["yes"]]],
    xojo: [['a = "// no" // one\n\' two\n', ["one", "two"]]],
    yaml: [["a: 'b # no' # yes\nc: |\n  # no\n  d\n# last\n", ["yes", "last"]]],
    zig: [['const a = "// no"; // yes\nconst b =\n    \\\\// no\n;\n', ["yes"]]]
};

describe("languages", () => {
    it("should have samples of all languages with extensions", () => {
        const names = Object.keys(languages).filter((name) => languages[name].extensions);
        assert.deepStrictEqual(Object.keys(samples).sort(), names.sort());
    });
    for (const [language, cases] of Object.entries(samples)) {
        it(`should find comments of ${language}`, () => {
            for (const [code, comments] of cases) {
                assert.deepStrictEqual(commentsOf(language, code), comments);
                assert.deepStrictEqual(
                    commentsOf(language, code.replaceAll("\n", "\r\n")),
                    comments.map((comment) => comment.replaceAll("\n", "\r\n")),
                    "CRLF"
                );
            }
        });
    }
    it("should be written in JSON, because users write the same format in the configuration", () => {
        assert.deepStrictEqual(JSON.parse(JSON.stringify(languages)), languages);
    });
    it("should read a comment without its end until the end of the text", () => {
        assert.deepStrictEqual(commentsOf("c", "/* a\nb"), ["a\nb"]);
        assert.deepStrictEqual(commentsOf("kotlin", "/* a /* b */ c"), ["a /* b */ c"]);
    });
});
