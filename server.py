"""Stateless prototype. Device records stay local; only submitted food IDs go to Sheets."""
from pathlib import Path
from typing import Literal
from datetime import date
import csv
import json
import os
import re
import httpx
from fastapi import FastAPI, Request, HTTPException
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, ConfigDict
ROOT = Path(__file__).resolve().parent
FOODS = json.loads((ROOT/'foods.json').read_text(encoding='utf-8'))
FOOD = {f['id']:f for f in FOODS}
assert len(FOOD)==len(FOODS)==12
app = FastAPI(title='Mattabusan · Google Sheets prototype')
@app.middleware('http')
async def protect(request: Request, call_next):
    # Cookie-authenticated mutations must originate from this application.
    if request.url.path.startswith('/api/') and request.method not in ('GET', 'HEAD', 'OPTIONS'):
        origin = request.headers.get('origin')
        allowed = {str(request.base_url).rstrip('/')}
        configured = os.getenv('APP_ORIGIN', '').rstrip('/')
        if configured:
            allowed.add(configured)
        render_origin = os.getenv('RENDER_EXTERNAL_URL', '').rstrip('/')
        if render_origin:
            allowed.add(render_origin)
        if origin and origin.rstrip('/') not in allowed:
            return JSONResponse({'detail':'Cross-origin request rejected.'}, status_code=403)
        if request.headers.get('sec-fetch-site') == 'cross-site':
            return JSONResponse({'detail':'Cross-site request rejected.'}, status_code=403)
    response = await call_next(request)
    response.headers['X-Content-Type-Options'] = 'nosniff'
    response.headers['Referrer-Policy'] = 'strict-origin-when-cross-origin'
    response.headers['X-Frame-Options'] = 'SAMEORIGIN'
    response.headers['Content-Security-Policy'] = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'self'; base-uri 'self'; form-action 'self'"
    if request.url.path.startswith('/api/'):
        response.headers['Cache-Control'] = 'no-store'
    return response

class Answers(BaseModel):
    form: Literal['hot','dry','cold','any']
    spice: Literal[0,1,2]
    base: Literal['meat','seafood','wheat','starch','any']
    texture: Literal['soft','noodles','chewy','panfried','sweet','any']
    drink: Literal['yes','no','food']
    adult: bool = False
    restrictions: list[Literal['no_pork','no_meat','no_seafood','vegan','no_alcohol','halal']] = Field(default_factory=list, max_length=6)
    allergies: list[Literal['wheat','egg','milk','soy','nuts','fish','shellfish','seeds']] = Field(default_factory=list, max_length=8)
    other: str = Field(default='',max_length=240)
    research_consent: bool = False
    language: Literal['ko','en'] = 'en'

def recommend(body: Answers):
    restrictions = set(body.restrictions)
    excluded = set(body.allergies)
    for key, tags in {'no_pork':['pork'], 'no_meat':['pork','meat'],
                      'no_seafood':['seafood','fish','shellfish'],
                      'vegan':['pork','meat','seafood','fish','shellfish','egg','milk'],
                      'no_alcohol':['alcohol']}.items():
        if key in restrictions:
            excluded.update(tags)
    strict = bool(restrictions or body.allergies or body.other.strip())
    ranked = []
    for index, food in enumerate(FOODS):
        if set(food['contains']) & excluded:
            continue
        if food['category']=='drink' and (body.drink!='yes' or not body.adult):
            continue
        score, reasons = 0, []
        if body.form=='hot' and food['form']=='hot' or body.form=='dry' and food['form'] in ('dry','saucy') or body.form=='cold' and food['form']=='cold':
            score += 5; reasons.append('form')
        if food['category']!='drink':
            score += 3 - abs(food['spice']-body.spice)*3
            if food['spice']>body.spice:
                score -= 4
            if food['base']==body.base or body.base=='starch' and food['base']=='rice':
                score += 5; reasons.append('base')
            if food['texture']==body.texture or body.texture=='chewy' and food['texture']=='springy':
                score += 6; reasons.append('texture')
            if body.spice==food['spice']:
                reasons.append('spice')
        elif body.drink=='yes' and body.adult:
            score = 21; reasons.append('drink')
        ranked.append({'food_id':food['id'],'score':score,'reasons':reasons,
                       'dietary_status':'needs_confirmation' if strict else 'not_assessed', '_order':index})
    ranked.sort(key=lambda x:(-x['score'], x['_order']))
    for r in ranked:
        r.pop('_order')
    # Generic dish names cannot certify ingredients, cross-contact or halal status.
    return {'recommendations':[] if strict else ranked[:3],
            'needs_confirmation':ranked[:6] if strict else [],
            'excluded_count':12-len(ranked), 'dietary_check_required':strict,
            'policy':'generic_dishes_are_not_dietary_certifications'}


@app.get('/api/foods')
def foods(): return FOODS

@app.post('/api/recommend')
def recommendation(body: Answers):
    return recommend(body)  # transient matching only; no answers are persisted

@app.get('/api/health')
def health():
    return {'ok':True,'foods':len(FOODS),'storage':'google_sheets','photo_storage':'device_only',
            'sheets_configured':bool(os.getenv('GOOGLE_SCRIPT_URL') and os.getenv('GOOGLE_SCRIPT_SECRET'))}

class Submission(BaseModel):
    model_config = ConfigDict(extra='forbid')
    submission_id: str = Field(pattern=r'^[a-zA-Z0-9_-]{16,100}$')
    foods: list[str] = Field(min_length=5,max_length=5)

@app.post('/api/submit')
async def submit(body: Submission):
    if len(set(body.foods))!=5 or any(fid not in FOOD for fid in body.foods):
        raise HTTPException(422,'Choose five different foods from the twelve-item guide.')
    url=os.getenv('GOOGLE_SCRIPT_URL','').strip()
    secret=os.getenv('GOOGLE_SCRIPT_SECRET','').strip()
    if not url or len(secret)<24:
        raise HTTPException(503,'집계 연결을 설정하지 않았어요. / Food counting is not configured yet.')
    if not re.fullmatch(r'https://script\.google\.com/macros/s/[A-Za-z0-9_-]+/exec',url):
        raise HTTPException(503,'GOOGLE_SCRIPT_URL must be an Apps Script /exec URL.')
    try:
        async with httpx.AsyncClient(follow_redirects=True,timeout=40) as client:
            response=await client.post(url,json={**body.model_dump(),'secret':secret})
            response.raise_for_status()
            result=response.json()
        if result.get('ok') is not True or result.get('submission_id')!=body.submission_id:
            raise ValueError('Script did not confirm submission')
        return {'ok':True,'submission_id':body.submission_id,'duplicate':bool(result.get('duplicate'))}
    except (httpx.HTTPError,ValueError,TypeError,AttributeError):
        raise HTTPException(502,'집계 확인에 실패했어요. 같은 제출번호로 다시 시도해주세요. / Retry with the same submission ID.')

@app.get('/api/merchants')
def merchants(q: str=''):
    items=[]
    if len(q.strip())>=2:
        with (ROOT/'data_templates/merchants.csv').open(encoding='utf-8-sig',newline='') as stream:
            for row in csv.DictReader(stream):
                if q.strip().casefold() not in (row.get('name','')+' '+row.get('address','')).casefold(): continue
                status=row.get('small_business_status','unconfirmed')
                if status=='verified' and (not row.get('verification_source') or row.get('verified_until','')<date.today().isoformat()): status='unconfirmed'
                items.append({**row,'small_business_status':status,'participating':row.get('participating')=='1'})
    return {'items':items[:20],'source':'operator_csv','automatic_sme_check':False}

@app.get('/admin')
def admin():
    return JSONResponse({'message':'이 버전은 구글 시트에서 집계를 확인합니다. 기존 SQLite 관리자 화면은 사용하지 않습니다.'})

app.mount('/static',StaticFiles(directory=ROOT/'static'),name='static')
@app.get('/')
def index(): return FileResponse(ROOT/'static/index.html')
