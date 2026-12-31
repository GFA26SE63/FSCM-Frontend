const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const ts=require('typescript');
const code=ts.transpileModule(fs.readFileSync(path.join(__dirname,'../src/app/layout/AppLayout.tsx'),'utf8'),{
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.ReactJSX},
}).outputText;

for(const route of ['inventory','users','retailers','products','warehouse-outbound','warehouse-inbound','warehouse-transfers','warehouse-factory-requests','warehouse-receipts','warehouse-issues','warehouse-trace']){
  test(`${route} keeps the phone menu available and closes it after navigation or Escape`,()=>{
    const state=[{matches:true},true,false,''];
    let hook=0;
    const mocks={
      react:{
        useState:()=>{const index=hook++;return [state[index],value=>{state[index]=value;}];},
        useRef:()=>({current:null}),useEffect:()=>{},
      },
      '@/shared/router/compat':{useLocation:()=>({pathname:`/${route}/document`,search:''})},
      './useListContextRestoration':{useListContextRestoration:()=>({current:null})},
      '@/shared/ui/PageReportContext':{PageReportContext:{Provider:'report-provider'}},'./PageReport':{PageReport:'report'},
      './Sidebar':{Sidebar:'sidebar'},'./Topbar':{Topbar:'topbar'},
    };
    const mod={exports:{}};
    new Function('require','module','exports',code)(name=>Object.hasOwn(mocks,name)?mocks[name]:require(name),mod,mod.exports);
    const render=()=>{hook=0;return mod.exports.AppLayout({children:'warehouse work'});};
    const topbar=tree=>tree.props.children.find(child=>child.type==='main').props.children[0].props;
    const sidebar=tree=>tree.props.children.find(child=>child.type==='sidebar').props;
    const tree=render();
    assert.match(tree.props.className,/app-shell-report/);
    assert.equal(topbar(tree).open,false);
    assert.equal(sidebar(tree).hidden,true);
    topbar(tree).toggle();
    assert.equal(topbar(render()).open,true);
    assert.equal(sidebar(render()).hidden,false);
    render().props.onKeyDown({key:'Escape'});
    assert.equal(topbar(render()).open,false);
    topbar(render()).toggle();
    sidebar(render()).onNavigate();
    assert.equal(topbar(render()).open,false);
    state[1]=false;
    assert.equal(sidebar(render()).hidden,false);
    topbar(render()).toggle();
    assert.equal(sidebar(render()).hidden,true);
    topbar(render()).toggle();
    assert.equal(sidebar(render()).hidden,false);
  });
}
