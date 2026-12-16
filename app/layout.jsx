import './globals.css';
export const metadata={title:'Tether | Sandbox',description:'Demonstration of protected payment workflows. No real funds.',robots:{index:false,follow:false}};
export default function Layout({children}){return <html lang="en"><body><header><a href="/" className="brand">tether<span>.</span></a><span className="tag">SANDBOX · NO REAL MONEY</span></header>{children}<footer><a href="/terms">Demo terms</a> · <a href="/privacy">Privacy</a> · <a href="/status">Sandbox status</a></footer></body></html>}
