// Produce a manual-only n8n workflow. No triggers, credentials or network nodes.
const { readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const read = file => readFileSync(join(__dirname,'..',file),'utf8').replace(/\r\n/g,'\n').trim();
const id = n => '2073240f-016b-4575-8e90-03b3c151c8' + String(n).padStart(2, '0');
const node = (n, name, type, typeVersion, x, y, parameters) =>
  ({id:id(n), name, type:'n8n-nodes-base.'+type, typeVersion, position:[x,y], parameters});
const code = (n, name, x, y, jsCode) => node(n, name, 'code', 2, x, y, {jsCode});
function build() {
  const policies = read('src/policy.js').split('if (typeof module')[0].trim();
  const inputs = read('examples/batch.json');
  const expected = read('examples/decisions.json');
  const nodes = [
    node(1,'Run sample','manualTrigger',1,0,320,{}),
    code(2,'Two snapshots',220,320,'return [{json: '+inputs+'}];'),
    code(3,'Recheck 8 quotes',460,320,policies+'\nreturn reviewBatch($input.first().json).map(json => ({json}));'),
    node(4,'Draft allowed?', 'if', 2.2,700,320,{
      conditions:{
        options:{caseSensitive:true,leftValue:'',typeValidation:'strict',version:2},
        conditions:[{id:id(20),leftValue:'={{ $json.status }}',rightValue:'DRAFT',operator:{type:'string',operation:'equals'}}],
        combinator:'and'
      },options:{}
    }),
    code(5,'Preview only',960,184,[
      'return $input.all().map(({json:r}) => {',
      "  if (!r.draftKey || r.removed) throw Error('Ineligible draft');",
      "  return {json:{...r, lane:'preview', text:'Any questions about your estimate '+r.quote+'? Reply here if you would like to discuss it.'}};",
      '});'
    ].join('\n')),
    code(6,'Withhold',960,464,[
      'return $input.all().map(({json:r}) => {',
      "  if (r.draftKey) throw Error('Draft key on blocked record');",
      "  return {json:{...r, lane:'withheld', text:null}};",
      '});'
    ].join('\n')),
    node(7,'Collect both paths','merge',3.2,1210,320,{mode:'append'}),
    code(8,'Assert eight outcomes',1460,320,[
      'const expected = '+expected+';',
      'const rows = $input.all().map(r => r.json).sort((a,b) => a.quote.localeCompare(b.quote));',
      "if(rows.length!==expected.length) throw Error('Missing or extra decision');",
      'return rows.map(({text, lane, ...row},i) => {',
      '  const needsText = expected[i].status === "DRAFT";',
      '  if (Boolean(text) !== needsText || lane !== (needsText ? "preview" : "withheld")) throw Error("Wrong branch");',
      '  if (!Object.keys(expected[i]).every(k=>row[k]===expected[i][k])) throw Error("Check "+expected[i].quote);',
      '  return {json:row};',
      '});'
    ].join('\n')),
    node(9,'Read first','stickyNote',1,-30,-70,{color:5,width:900,height:180,
      content:'## Who still needs a follow-up?\\nRun the sample manually. Compare the queue at 16:00 UTC with the recheck at 16:02. Select Recheck 8 quotes to inspect the two removals.\\n\\nOnly synthetic data. No outbound actions. The final assertion is for this exact fixture.'.replace(/\\n/g,'\n')})
  ];
  const link=(to,index=0)=>({node:nodes[to-1].name,type:'main',index});
  const connections={};
  const linkNode=(from,...out)=>{connections[nodes[from-1].name]={main:out.map(endpoint=>[endpoint])};};
  linkNode(1,link(2));linkNode(2,link(3));linkNode(3,link(4));linkNode(4,link(5),link(6));
  linkNode(5,link(7));linkNode(6,link(7,1));linkNode(7,link(8));
  return JSON.stringify({name:'Quote follow-up | reply before reminder',active:false,nodes,connections,settings:{executionOrder:'v1'},pinData:{},tags:[]},null,2)+'\n';
}
if(require.main===module)writeFileSync(join(__dirname,'quote-review.json'),build());
module.exports=build;
