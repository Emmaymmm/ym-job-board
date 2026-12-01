import{R as e}from"./schemas-CDLslpZs.js";import{t}from"./engine-_Y4Z1T9F.js";function n(n,r){let i=t[n];if(!i)throw Error(`Unknown AI task ${n}`);let a=i.web?.(r)??null,{$schema:o,...s}=e(i.schema);return{prompt:`${a===`search`?`Use web search now. Find real postings that are open today and give each one its real link. Never invent a posting, company or link; return fewer results rather than made-up ones.

`:a===`fetch`?`If you can browse the web, open the posting link given below and read the job description before answering.

`:``}${i.system}\n\n${i.prompt(r)}\n\nReply with only one JSON object (no other text) matching this JSON Schema:\n${JSON.stringify(s,null,2)}`,web:a}}export{n as manualPrompt};