"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeHighlight from "rehype-highlight";
import "highlight.js/styles/github-dark.css";

interface MarkdownContentProps {
  content: string;
}

export default function MarkdownContent({ content }: MarkdownContentProps) {
  return (
    <div className="min-w-0 max-w-full [overflow-wrap:anywhere]">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeHighlight]}
        components={{
          h1: ({ children }) => (
            <h1 className="text-2xl sm:text-3xl font-bold text-white mb-4 mt-8 first:mt-0">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="text-xl sm:text-2xl font-bold text-white mb-3 mt-6">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="text-lg sm:text-xl font-semibold text-white mb-2 mt-4">
              {children}
            </h3>
          ),
          p: ({ children }) => (
            <p className="text-gray-300 leading-relaxed mb-4">
              {children}
            </p>
          ),
          ul: ({ children }) => (
            <ul className="list-disc pl-5 text-gray-300 mb-4 space-y-2">
              {children}
            </ul>
          ),
          ol: ({ children }) => (
            <ol className="list-decimal pl-5 text-gray-300 mb-4 space-y-2">
              {children}
            </ol>
          ),
          li: ({ children }) => (
            <li className="leading-relaxed">{children}</li>
          ),
          code: ({ className, children, ...props }) => {
            const isHighlightedBlock = Boolean(
              className && /\b(language-|hljs)\b/.test(className),
            );
            return isHighlightedBlock ? (
              <code {...props} className={`${className} font-mono text-xs sm:text-sm`}>
                {children}
              </code>
            ) : (
              <code
                {...props}
                className="bg-gray-800 text-violet-300 px-1.5 py-0.5 rounded text-xs sm:text-sm font-mono [overflow-wrap:anywhere]"
              >
                {children}
              </code>
            );
          },
          pre: ({ children }) => (
            <pre className="bg-gray-950 text-gray-100 p-4 rounded-lg overflow-x-auto text-xs sm:text-sm font-mono mb-4 [&_code]:bg-transparent [&_code]:text-inherit [&_code]:p-0 [&_code]:rounded-none [&_code]:[overflow-wrap:normal]">
              {children}
            </pre>
          ),
          a: ({ children, href }) => (
            <a
              href={href}
              className="text-violet-400 hover:text-violet-300 underline"
              target={href?.startsWith("http") ? "_blank" : undefined}
              rel={href?.startsWith("http") ? "noopener noreferrer" : undefined}
            >
              {children}
            </a>
          ),
          blockquote: ({ children }) => (
            <blockquote className="border-l-4 border-violet-600 pl-4 italic text-gray-400 mb-4">
              {children}
            </blockquote>
          ),
          table: ({ children }) => (
            <div className="w-full max-w-full overflow-x-auto mb-4">
              <table className="min-w-full border border-gray-700 border-collapse">
                {children}
              </table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="bg-gray-800">{children}</thead>
          ),
          tbody: ({ children }) => (
            <tbody className="divide-y divide-gray-700">{children}</tbody>
          ),
          tr: ({ children }) => <tr>{children}</tr>,
          th: ({ children }) => (
            <th className="px-3 sm:px-4 py-2 text-left text-xs sm:text-sm font-semibold text-white whitespace-nowrap">
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className="px-3 sm:px-4 py-2 text-xs sm:text-sm text-gray-300 align-top">
              {children}
            </td>
          ),
          img: ({ src, alt }) => {
            if (typeof src === "string" && src.match(/\.(mp4|webm|mov)$/i)) {
              return (
                <div className="mb-4">
                  <video
                    controls
                    className="rounded-lg max-w-full h-auto"
                    style={{ maxWidth: "800px" }}
                  >
                    <source src={src} type={`video/${src.split(".").pop()}`} />
                    Your browser does not support the video tag.
                  </video>
                </div>
              );
            }
            return (
              <img
                src={src}
                alt={alt}
                className="rounded-lg mb-4 max-w-full h-auto"
              />
            );
          },
          hr: () => <hr className="border-gray-700 my-6" />,
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
