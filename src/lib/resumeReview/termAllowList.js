/**
 * Terms that must never be reported as spelling mistakes (requirements AC5.2, N4.3).
 * Lower-case; matched against a spelling finding's quote after trimming punctuation. Used only to DROP
 * false findings from the AI; it never creates findings.
 */

const TERMS = `
c c++ c# java javascript typescript python golang go rust kotlin swift dart php ruby perl scala r matlab julia
html html5 css css3 sass scss tailwind tailwindcss bootstrap jquery
react reactjs react.js react-native nextjs next.js vue vuejs nuxt angular angularjs svelte redux zustand
node nodejs node.js express expressjs nestjs fastapi flask django spring springboot spring-boot hibernate laravel rails
graphql rest restful grpc websocket websockets json xml yaml api apis sdk cli
sql mysql postgresql postgres sqlite mongodb mongo redis cassandra dynamodb firebase firestore supabase oracle mariadb
aws gcp azure ec2 s3 lambda cloudfront heroku vercel netlify docker kubernetes k8s terraform ansible jenkins ci/cd devops
git github gitlab bitbucket jira confluence postman figma canva
linux ubuntu unix bash shell powershell windows macos android ios
tensorflow pytorch keras scikit-learn sklearn pandas numpy scipy matplotlib seaborn opencv nltk spacy huggingface
xgboost lightgbm llm llms nlp cnn rnn lstm gan bert gpt rag ml ai dl genai
tableau powerbi power-bi excel ms-excel vba spss sas
arduino raspberry iot embedded verilog vhdl fpga autocad solidworks catia ansys revit staad
seo sem crm erp sap tally gst
oop oops dsa dbms os cn coa daa toc
ux ui ui/ux uiux frontend backend fullstack full-stack mern mean lamp jamstack saas microservices
b.tech btech b.e be b.sc bsc bca mca m.tech mtech m.sc msc mba bba b.com bcom m.com mcom b.a m.a ph.d phd
cgpa sgpa gpa cbse icse hsc ssc puc isc jee neet gate cat gre toefl ielts nptel
iit iits nit nits iiit iiits bits iim iims iisc vit srm kiit manipal amity aktu vtu anna mumbai pune delhi
nss ncc tnp t&p hod
pvt ltd llp inc
intern internship hackathon hackathons
`;

export const TERM_ALLOW_LIST = new Set(TERMS.split(/\s+/).filter(Boolean));

/** True when a quote is a single allowed term (case-insensitive, outer punctuation ignored). */
export function isAllowedTerm(quote) {
  const t = String(quote ?? '')
    .trim()
    .toLowerCase()
    .replace(/^[("'“‘[]+|[)"'”’\],.;:!?]+$/g, '');
  if (!t) return false;
  if (TERM_ALLOW_LIST.has(t)) return true;
  // Multi-word names listed in hyphenated form, e.g. "React Native" → "react-native".
  if (TERM_ALLOW_LIST.has(t.replace(/\s+/g, '-'))) return true;
  // A short run of allowed terms, e.g. "Node.js, Express".
  const parts = t.split(/[\s,/]+/).filter(Boolean);
  return parts.length > 1 && parts.length <= 4 && parts.every((p) => TERM_ALLOW_LIST.has(p));
}
