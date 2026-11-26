"""Stateless prototype. Device records stay local; only submitted food IDs go to Sheets."""
from pathlib import Path
from typing import Literal
from datetime import date, datetime, timezone, timedelta
import asyncio
import time
import unicodedata
from functools import lru_cache
import csv
import json
import os
import re
import httpx
from fastapi import FastAPI, Request, HTTPException
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, ConfigDict, model_validator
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
    response.headers['Content-Security-Policy'] = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob: https://tile.openstreetmap.org; connect-src 'self'; frame-ancestors 'self'; base-uri 'self'; form-action 'self'"
    if request.url.path.startswith('/api/'):
        response.headers['Cache-Control'] = 'no-store'
    return response

class Answers(BaseModel):
    form: Literal['hot','dry','cold','any']
    spice: Literal[0,1,2,'any']
    base: Literal['meat','seafood','wheat','starch','any']
    texture: Literal['soft','noodles','chewy','panfried','sweet','any']
    drink: Literal['yes','no','food']
    adult: bool = False
    restrictions: list[Literal['no_pork','no_meat','no_seafood','vegan','no_alcohol','halal']] = Field(default_factory=list, max_length=6)
    allergies: list[Literal['wheat','egg','milk','soy','nuts','fish','shellfish','seeds']] = Field(default_factory=list, max_length=8)
    other: str = Field(default='',max_length=240)
    research_consent: bool = False
    language: Literal['ko','en','zh','ja'] = 'en'

RESTRICTION_TAGS = {
    'no_pork': {'pork'},
    'no_meat': {'meat', 'pork'},
    'no_seafood': {'seafood', 'fish', 'shellfish', 'crustaceans', 'molluscs'},
    'vegan': {'meat', 'pork', 'seafood', 'fish', 'shellfish', 'crustaceans', 'molluscs', 'egg', 'milk'},
    'no_alcohol': {'alcohol'},
}
ALLERGEN_GROUPS = {'shellfish': {'molluscs', 'crustaceans'}, 'seeds': {'sesame'}}
SURVEY_VALUES = {'form': {'saucy': 'dry'}, 'base': {'rice': 'starch'},
                 'texture': {'springy': 'chewy'}}


def allows_recipe(food, restrictions, avoided_ingredients, allergens):
    diet = food['dietary']
    present = set(food['contains']).union(diet['allergens_present'])
    if 'halal' in restrictions:  # No restaurant-level certification in this catalogue.
        return False
    if 'vegan' in restrictions and diet['vegan'] == 'no':
        return False
    if present & avoided_ingredients:
        return False
    # Quiz allergy choices cover both typical ingredients and documented possible exposure.
    return allergens.isdisjoint(present.union(food['possible'], diet['allergens_check']))


def recommend(body: Answers):
    restrictions = set(body.restrictions)
    avoided = set().union(*(RESTRICTION_TAGS.get(key, set()) for key in restrictions))
    allergens = set(body.allergies)
    for key in body.allergies:
        allergens.update(ALLERGEN_GROUPS.get(key, ()))
    strict = bool(restrictions or allergens or body.other.strip())
    selected = {key: getattr(body, key) for key in ('form', 'spice', 'base', 'texture')
                if getattr(body, key) != 'any'}
    meals, drinks = [], []
    can_broaden = False
    for food in FOODS:
        if not allows_recipe(food, restrictions, avoided, allergens):
            continue
        item = {'food_id': food['id'], 'dietary_status': 'needs_confirmation' if strict else 'not_assessed'}
        if food['category'] == 'drink':
            if body.drink == 'yes' and body.adult:
                drinks.append({**item, 'reasons': ['drink'], 'score': 1})
            continue
        mismatches = set()
        for key, answer in selected.items():
            primary = SURVEY_VALUES.get(key, {}).get(food[key], food[key])
            if answer != primary and answer not in food.get('also_matches', {}).get(key, ()):
                mismatches.add(key)
        if not mismatches:
            meals.append({**item, 'reasons': list(selected), 'score': len(selected)})
        elif mismatches <= {'base', 'texture'}:
            can_broaden = True
    return {'recommendations': [] if strict else meals[:3],
            'needs_confirmation': meals[:6] if strict else [],
            'drink_pairings': drinks if meals else [],
            'can_broaden_tastes': not meals and can_broaden,
            'excluded_count': len(FOODS) - len(meals) - (len(drinks) if meals else 0),
            'dietary_check_required': strict, 'policy': 'generic_dishes_are_not_dietary_certifications'}


@app.get('/api/foods')
def foods(): return FOODS

@app.get('/api/pickups')
def pickup_locations():
    """Public venue proposals, not promises of a staffed collection point."""
    try:
        data=json.loads((ROOT/'pickup_locations.json').read_text(encoding='utf-8'))
        rows=data['locations']
        assert isinstance(rows,list) and len(rows)<=50
        assert len({r['id'] for r in rows})==len(rows)
        for row in rows:
            assert row['status'] in ('candidate','active')
            assert row['category'] in ('airport','bus_terminal','ferry_terminal','public_office','metro')
            assert 34.8<float(row['latitude'])<35.5 and 128.7<float(row['longitude'])<129.5
            assert all(isinstance(row['name'][lang],str) and row['name'][lang].strip() for lang in ('ko','en','zh','ja'))
            assert row['address'] and row['source_url'].startswith('https://')
        return data
    except (OSError,ValueError,KeyError,TypeError,AssertionError):
        raise HTTPException(503,'PICKUP_LOCATIONS_UNAVAILABLE')

@app.post('/api/recommend')
def recommendation(body: Answers):
    return recommend(body)  # transient matching only; no answers are persisted


POLICY_VERSION = '2026-11-23-v2'
LANGS = ['ko','en','zh','ja']
_cache = {'at':0, 'rows':None}
_registry_lock = asyncio.Lock()
MERCHANT_LOOKUP_TIMEOUT = 2.0

def settings():
    cfg=json.loads((ROOT/'settings.json').read_text(encoding='utf-8'))
    cfg['privacy']['contact']=os.getenv('PRIVACY_CONTACT',cfg['privacy']['contact']).strip()
    cfg['privacy']['ready']=bool(re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]+',cfg['privacy']['contact']))
    cfg['privacy']['version']=POLICY_VERSION
    cfg['merchant_source']=os.getenv('MERCHANTS_SOURCE',cfg.get('merchant_source','sheet'))
    return cfg

async def script_call(payload):
    url=os.getenv('GOOGLE_SCRIPT_URL','').strip()
    secret=os.getenv('GOOGLE_SCRIPT_SECRET','').strip()
    if not url or len(secret)<24:
        raise HTTPException(503,'SHEETS_NOT_CONFIGURED')
    if not re.fullmatch(r'https://script\.google\.com/macros/s/[A-Za-z0-9_-]+/exec',url):
        raise HTTPException(503,'INVALID_SCRIPT_URL')
    try:
        async with httpx.AsyncClient(follow_redirects=True,timeout=45) as client:
            response=await client.post(url,json={**payload,'secret':secret})
            response.raise_for_status()
            result=response.json()
        if not isinstance(result,dict) or result.get('ok') is not True:
            code=result.get('error') if isinstance(result,dict) else ''
            if code=='upgrade_required':raise HTTPException(503,'SHEETS_UPDATE_REQUIRED')
            if code in ('merchant_ineligible','consent_required','invalid_payload','id_payload_conflict'):
                raise HTTPException(422,code.upper())
            raise ValueError('Unconfirmed script response')
        return result
    except (httpx.HTTPError,ValueError,TypeError,AttributeError):
        raise HTTPException(502,'SHEETS_RETRY')

def parse_merchant(row):
    sid=str(row.get('store_id','')).strip()
    status=str(row.get('small_business_status','unconfirmed')).strip()
    until=str(row.get('verified_until','')).strip()[:10]
    source=str(row.get('verification_source','')).strip()
    try: valid_until=date.fromisoformat(until)>=date.today()
    except ValueError: valid_until=False
    if status=='verified' and (not source or not valid_until): status='unconfirmed'
    return {'store_id':sid,'name':str(row.get('name','')).strip()[:120],
            'address':str(row.get('address','')).strip()[:240],
            'small_business_status':status,'verified_until':until,
            'evidence_registered':bool(source),'participating':str(row.get('participating','')).lower() in ('1','true'),
            'food_ids':[x.strip() for x in str(row.get('food_ids','')).split('|') if x.strip()]}

async def registry():
    cfg=settings()
    if cfg['merchant_source']=='csv':
        with (ROOT/'data_templates/merchants.csv').open(encoding='utf-8-sig',newline='') as stream:
            rows=list(csv.DictReader(stream))
    else:
        async with _registry_lock:
            if _cache['rows'] is None or time.monotonic()-_cache['at']>60:
                result=await script_call({'action':'merchants'})
                _cache.update(rows=result.get('items',[]),at=time.monotonic())
            rows=_cache['rows']
    parsed=[parse_merchant(r) for r in rows]
    ids=[r['store_id'] for r in parsed]
    if len(set(ids))!=len(ids):raise HTTPException(503,'DUPLICATE_MERCHANT_ID')
    return [r for r in parsed if r['store_id'] and r['name']]

def eligible(m):
    return m['small_business_status']=='verified' and m['participating'] and m['evidence_registered'] and m['verified_until']>=date.today().isoformat()

@app.get('/api/config')
async def config():
    cfg=settings()
    try:
        rows=await asyncio.wait_for(registry(),timeout=MERCHANT_LOOKUP_TIMEOUT); available=True
    except (HTTPException,TimeoutError):
        rows=[]; available=False
    return {**cfg,'languages':LANGS,'registered_eligible_merchants':sum(eligible(m) for m in rows),
            'merchant_registry_available':available,'rating_scale':{'min':0.5,'max':5,'step':0.5}}

@app.get('/api/health')
def health():
    return {'ok':True,'foods':len(FOODS),'storage':'google_sheets_v2','photo_storage':'device_only',
            'sheets_configured':bool(os.getenv('GOOGLE_SCRIPT_URL') and os.getenv('GOOGLE_SCRIPT_SECRET')),
            'privacy_ready':settings()['privacy']['ready']}

class Profile(BaseModel):
    model_config=ConfigDict(extra='forbid')
    country: str=Field(min_length=1,max_length=80)
    gender: Literal['female','male','non_binary','other','prefer_not']
    age_band: Literal['14_18','19_24','25_34','35_44','45_54','55_64','65_plus','prefer_not']

class Consent(BaseModel):
    model_config=ConfigDict(extra='forbid')
    agreed: Literal[True]
    version: str=Field(max_length=40)
    agreed_at: datetime

class FoodRecord(BaseModel):
    model_config=ConfigDict(extra='forbid')
    slot: int=Field(ge=0,le=4)
    food_id: str | None=None
    custom_name: str=Field(default='',max_length=80)
    store_id: str=Field(min_length=1,max_length=100)
    store_name: str=Field(default='',max_length=120)
    store_address: str=Field(default='',max_length=240)
    store_source: Literal['verified','public_data','manual']='verified'
    market_code: str=Field(default='',max_length=24)
    market_stall: str=Field(default='',max_length=80)
    rating: float=Field(ge=0.5,le=5,allow_inf_nan=False)
    @model_validator(mode='after')
    def food_and_rating(self):
        if self.rating*2!=int(self.rating*2): raise ValueError('Rating must use half-star increments.')
        if self.food_id:
            if self.food_id not in FOOD or self.custom_name.strip(): raise ValueError('Invalid food')
        elif not self.custom_name.strip():raise ValueError('Custom food requires a name')
        if any(ord(c)<32 for c in self.custom_name):raise ValueError('Invalid characters')
        if self.market_code and (self.store_source!='manual' or self.store_id!='manual-market-'+self.market_code):raise ValueError('Invalid market selection')
        if self.market_stall.strip() and not self.market_code:raise ValueError('A market is required for a stall')
        return self

class Submission(BaseModel):
    model_config=ConfigDict(extra='forbid')
    submission_id: str=Field(pattern=r'^[a-zA-Z0-9_-]{16,100}$')
    language: Literal['ko','en','zh','ja']='en'
    profile: Profile
    consent: Consent
    adult_confirmed: bool=False
    records: list[FoodRecord]=Field(min_length=5,max_length=5)
    @model_validator(mode='after')
    def different(self):
        if len({r.slot for r in self.records})!=5:raise ValueError('Duplicate slots')
        keys=[r.food_id or 'custom:'+unicodedata.normalize('NFKC',r.custom_name).strip().casefold() for r in self.records]
        if len(set(keys))!=5:raise ValueError('Choose five different foods')
        if any(r.food_id=='sanseong-makgeolli' for r in self.records) and (not self.adult_confirmed or self.profile.age_band=='14_18'):
            raise ValueError('Alcohol requires legal drinking age confirmation')
        return self

@app.post('/api/submit')
async def submit(body: Submission):
    cfg=settings()
    if not cfg['privacy']['ready']:raise HTTPException(503,'PRIVACY_NOT_CONFIGURED')
    if body.consent.version!=POLICY_VERSION:raise HTTPException(422,'CONSENT_REQUIRED')
    if body.consent.agreed_at.tzinfo is None or body.consent.agreed_at>datetime.now(timezone.utc)+timedelta(minutes=5):raise HTTPException(422,'CONSENT_REQUIRED')
    if not body.profile.country.strip():raise HTTPException(422,'PROFILE_REQUIRED')
    # Public listings and manually entered restaurants are recordable without
    # claiming that their small-business eligibility has been verified.
    rows={m['store_id']:m for m in await registry()} if any(r.store_source=='verified' for r in body.records) else {}
    public={c['candidate_id']:c for c in candidates()} if any(r.store_source=='public_data' for r in body.records) else {}
    records=[]
    for r in sorted(body.records,key=lambda x:x.slot):
        if r.store_source=='verified':
            m=rows.get(r.store_id)
            if not m or not eligible(m):raise HTTPException(422,'MERCHANT_INELIGIBLE')
            if r.food_id and m['food_ids'] and r.food_id not in m['food_ids']:raise HTTPException(422,'MERCHANT_MENU_MISMATCH')
            name,address,until,status=m['name'],m['address'],m['verified_until'],'verified'
        else:
            if not cfg.get('allow_unverified_merchants',True):raise HTTPException(422,'MERCHANT_INELIGIBLE')
            until,status='','unconfirmed'
            if r.store_source=='public_data':
                m=public.get(r.store_id.removeprefix('public-')) if r.store_id.startswith('public-') else None
                if not m:raise HTTPException(422,'UNKNOWN_PUBLIC_STORE')
                name,address=m['name'],m['address']
            elif r.market_code:
                m=market_by_code().get(r.market_code)
                if not m:raise HTTPException(422,'UNKNOWN_MARKET')
                name=m['name']+' · '+(r.market_stall.strip() or '점포명 미상')
                address=m['address']
            else:
                if r.store_id.startswith('manual-market-'):raise HTTPException(422,'UNKNOWN_MARKET')
                if not r.store_id.startswith('manual-') or not r.store_name.strip():raise HTTPException(422,'STORE_NAME_REQUIRED')
                name,address=r.store_name.strip(),r.store_address.strip()
        records.append({**r.model_dump(),'custom_name':r.custom_name.strip(),
                        'food_name':FOOD[r.food_id]['name']['ko'] if r.food_id else r.custom_name.strip(),
                        'store_name':name,'store_address':address,'store_verified_until':until,'store_verification':status})
    needs_flexible=any(r['store_verification']!='verified' for r in records)
    payload={**body.model_dump(mode='json'),'action':'submit_v3' if needs_flexible else 'submit_v2','records':records,
             'retention_days':cfg['privacy']['retention_days'],'merchant_source':cfg['merchant_source'],
             'allow_unverified_merchants':cfg.get('allow_unverified_merchants',True)}
    result=await script_call(payload)
    if result.get('submission_id')!=body.submission_id:raise HTTPException(502,'SHEETS_RETRY')
    return {'ok':True,'submission_id':body.submission_id,'duplicate':bool(result.get('duplicate'))}

@lru_cache(maxsize=1)
def candidates():
    path=ROOT/'data_templates/restaurant_candidates.csv'
    if not path.exists():return []
    with path.open(encoding='utf-8-sig',newline='') as stream:
        return [{'candidate_id':r['candidate_id'],'name':r['name'],'address':r['address']} for r in csv.DictReader(stream)]

@lru_cache(maxsize=1)
def market_by_code():
    path=ROOT/'data_templates/busan_markets.csv'
    if not path.exists():return {}
    with path.open(encoding='utf-8-sig',newline='') as stream:
        return {r['market_code']:{k:r[k] for k in ('market_code','name','address','district','source','data_date')} for r in csv.DictReader(stream)}

@app.get('/api/merchants')
async def merchants(q: str='',food_id: str=''):
    try:rows=await asyncio.wait_for(registry(),timeout=MERCHANT_LOOKUP_TIMEOUT)
    except (HTTPException,TimeoutError):rows=[]
    q=q.strip()[:100].casefold()
    items=[m for m in rows if eligible(m) and (not q or q in (m['name']+' '+m['address']).casefold())
           and (not food_id or not m['food_ids'] or food_id in m['food_ids'])]
    search_candidates=[c for c in candidates() if q and q in (c['name']+' '+c['address']).casefold()][:12]
    search_markets=[m for m in market_by_code().values() if q and q in (m['name']+' '+m['address']+' '+m['market_code']).casefold()][:12]
    return {'items':items[:50],'candidates':search_candidates,'markets':search_markets,'total':len(items),'source':settings()['merchant_source'],
            'automatic_sme_check':False,'verified_only':False,'manual_entry_allowed':True}

@app.get('/admin')
def admin():
    return JSONResponse({'message':'이 버전은 구글 시트에서 집계를 확인합니다. 기존 SQLite 관리자 화면은 사용하지 않습니다.'})

app.mount('/static',StaticFiles(directory=ROOT/'static'),name='static')
@app.get('/')
def index(): return FileResponse(ROOT/'static/index.html')



