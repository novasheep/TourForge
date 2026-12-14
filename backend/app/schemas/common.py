from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field, field_validator


class ApiResponse(BaseModel):
    success: bool = True
    data: Any = None
    message: str = ""


class SourceRef(BaseModel):
    title: str
    url: str = ""
    confidence: float = 0.7


class ResourceOut(BaseModel):
    id: int
    village_id: int
    merchant_id: Optional[int] = None
    merchant_ids: List[int] = Field(default_factory=list)
    merchant_names: List[str] = Field(default_factory=list)
    name: str
    resource_type: str
    address: str = ""
    description: str = ""
    cover_image_url: str = ""
    images: List[str] = Field(default_factory=list)
    amap_poi_id: str = ""
    longitude: float = 0
    latitude: float = 0
    open_time: str = ""
    open_time_json: Dict[str, Any] = Field(default_factory=dict)
    duration_minutes: int = 45
    estimated_cost: float = 0
    culture_score: float = 0
    local_benefit_score: float = 0
    popularity_score: float = 0
    hub_name: str = ""
    hub_type: str = ""
    hub_distance_meters: int = 0
    distance_meters: int = 0
    tags: List[str] = Field(default_factory=list)
    verification_status: str = "pending"
    source_url: str = ""
    availability_status: str = "unknown"
    capacity: int = 0
    remaining: int = 0
    availability_note: str = ""

    @field_validator("open_time_json", mode="before")
    @classmethod
    def normalize_missing_open_time(cls, value: Any) -> Any:
        return {} if value is None else value

    @field_validator("images", mode="before")
    @classmethod
    def normalize_missing_images(cls, value: Any) -> Any:
        return [] if value is None else value

    model_config = {"from_attributes": True}


class VillageOut(BaseModel):
    id: int
    name: str
    province: str = ""
    city: str = ""
    district: str = ""
    town: str = ""
    region_display: str = ""
    description: str = ""
    center_lng: float = 0
    center_lat: float = 0
    cover_image_url: str = ""
    images: List[str] = Field(default_factory=list)
    village_type: str = "village"
    sort_order: int = Field(default=0, ge=0)
    development_stage: str = "pilot"
    verification_level: str = "seed"
    source_url: str = ""
    amap_poi_id: str = ""
    vr_enabled: bool = False

    @field_validator("images", mode="before")
    @classmethod
    def normalize_missing_images(cls, value: Any) -> Any:
        return [] if value is None else value

    model_config = {"from_attributes": True}


class CultureDocumentOut(BaseModel):
    id: int
    village_id: int
    title: str
    content: str
    images: List[Dict[str, Any]] = Field(default_factory=list)
    source_url: str = ""
    review_status: str = "source_confirmed"
    tags: List[str] = Field(default_factory=list)

    @field_validator("tags", mode="before")
    @classmethod
    def normalize_missing_tags(cls, value: Any) -> Any:
        return [] if value is None else value

    @field_validator("images", mode="before")
    @classmethod
    def normalize_missing_images(cls, value: Any) -> Any:
        return [] if value is None else value

    model_config = {"from_attributes": True}


class ChatRequest(BaseModel):
    message: str
    session_id: Optional[int] = None
    guest_id: Optional[str] = None
    village_id: Optional[int] = None
    input_type: str = "text"
    location: Optional[str] = None  # 用户当前位置描述，如「上海市松江区」
    longitude: Optional[float] = None
    latitude: Optional[float] = None


class ChatResponse(BaseModel):
    session_id: int
    answer: str
    tool_calls: List[Dict[str, Any]] = Field(default_factory=list)
    sources: List[SourceRef] = Field(default_factory=list)
    itinerary_id: Optional[int] = None


class ItineraryGenerateRequest(BaseModel):
    session_id: Optional[int] = None
    village_id: Optional[int] = None
    destination: str = ""
    days: int = 1
    people: int = 2
    budget: float = 600
    interests: List[str] = Field(default_factory=lambda: ["非遗文化", "自然风光", "乡村美食"])
    transport: str = "walking"
    walking_level: str = "medium"


class RoutePoint(BaseModel):
    name: str = ""
    longitude: float
    latitude: float


class RoutePlanRequest(BaseModel):
    points: List[RoutePoint]
    mode: str = "driving"
    city: str = ""
    # 缓存作用域：传入后按「作用域 + 点位指纹」读写缓存，避免重复调用高德
    scope_type: str = ""
    scope_id: int = 0
    day: int = 0
    # 用户主动刷新：忽略缓存强制重算
    refresh: bool = False


class ItineraryItemOut(BaseModel):
    id: int
    resource_id: Optional[int] = None
    day: int
    order_no: int
    place_name: str
    longitude: float = 0
    latitude: float = 0
    arrival_time: str
    duration_minutes: int
    estimated_cost: float
    reservation_status: str
    verification_status: str
    reason: str
    meta_json: Dict[str, Any] = Field(default_factory=dict)

    model_config = {"from_attributes": True}


class ItineraryOut(BaseModel):
    id: int
    village_id: int
    title: str
    status: str
    session_id: Optional[int] = None
    map_url: str = ""
    guide_text: str = ""
    weather_json: Dict[str, Any] = Field(default_factory=dict)
    pinned: bool = False
    total_cost: float
    total_minutes: int
    request_json: Dict[str, Any] = Field(default_factory=dict)
    score_json: Dict[str, Any] = Field(default_factory=dict)
    items: List[ItineraryItemOut] = Field(default_factory=list)

    @field_validator("guide_text", mode="before")
    @classmethod
    def normalize_missing_guide(cls, value: Any) -> Any:
        return "" if value is None else value

    @field_validator("weather_json", mode="before")
    @classmethod
    def normalize_missing_weather(cls, value: Any) -> Any:
        return {} if value is None else value

    model_config = {"from_attributes": True}


class CultureAskRequest(BaseModel):
    question: str
    village_id: Optional[int] = 1


class DifyStatusOut(BaseModel):
    enabled: bool
    base_url_configured: bool
    chatflow_configured: bool
    workflow_configured: bool
    knowledge_configured: bool
    integration_mode: str = "server_side_api"


class MerchantOut(BaseModel):
    id: int
    village_id: int
    name: str
    contact_name: str = ""
    contact_phone: str = ""
    merchant_type: str = "local_operator"
    description: str = ""
    status: str = "active"

    model_config = {"from_attributes": True}


class InquiryCreate(BaseModel):
    village_id: int = 1
    resource_id: Optional[int] = None
    merchant_id: Optional[int] = None
    itinerary_id: Optional[int] = None
    session_id: Optional[int] = None
    guest_id: str = ""
    visitor_name: str = ""
    contact: str = ""
    preferred_time: str = ""
    people_count: int = 1
    message: str = ""


class InquiryOut(BaseModel):
    id: int
    village_id: int
    resource_id: Optional[int] = None
    merchant_id: Optional[int] = None
    itinerary_id: Optional[int] = None
    session_id: Optional[int] = None
    guest_id: str = ""
    visitor_name: str = ""
    contact: str = ""
    preferred_time: str = ""
    people_count: int = 1
    message: str = ""
    status: str = "submitted"

    model_config = {"from_attributes": True}


class InquiryStatusUpdate(BaseModel):
    status: str


class FavoriteCreate(BaseModel):
    guest_id: str = ""
    target_type: str
    target_id: int
    note: str = ""


class FavoriteOut(BaseModel):
    id: int
    guest_id: str
    target_type: str
    target_id: int
    note: str = ""
    title: str = ""
    cover_image_url: str = ""
    link: str = ""
    created_at: Any = None

    model_config = {"from_attributes": True}


class AdminOverview(BaseModel):
    village_id: int
    resource_count: int
    verified_resource_count: int
    merchant_count: int
    inquiry_count: int
    itinerary_count: int
    chat_session_count: int
    pending_inquiry_count: int
    closed_resource_count: int = 0
    top_resource_types: Dict[str, int] = Field(default_factory=dict)


class ResourceMerchantUpdate(BaseModel):
    merchant_ids: List[int] = Field(default_factory=list)


class AuditLogOut(BaseModel):
    id: int
    actor_user_id: Optional[int] = None
    actor_role: str = ""
    action: str
    target_type: str
    target_id: Optional[int] = None
    detail_json: Dict[str, Any] = Field(default_factory=dict)
    created_at: Any = None

    model_config = {"from_attributes": True}


class UserAccountOut(BaseModel):
    id: int
    username: str
    role: str
    roles: List[str] = Field(default_factory=list)
    name: str = ""
    avatar_url: str = ""
    status: str = "active"
    merchant_id: Optional[int] = None
    merchant_ids: List[int] = Field(default_factory=list)

    model_config = {"from_attributes": True}


class UserAccountCreate(BaseModel):
    username: str
    password: str
    role: str = "user"
    name: str = ""
    status: str = "active"
    merchant_id: Optional[int] = None


class UserAccountUpdate(BaseModel):
    role: Optional[str] = None
    name: Optional[str] = None
    status: Optional[str] = None
    avatar_url: Optional[str] = None


class PasswordResetRequest(BaseModel):
    password: str


class ChangePasswordRequest(BaseModel):
    old_password: str
    new_password: str


class ProfileUpdateRequest(BaseModel):
    name: Optional[str] = None
    avatar_url: Optional[str] = None


class VillageCreate(BaseModel):
    name: str
    province: str = ""
    city: str = ""
    district: str = ""
    town: str = ""
    description: str = ""
    center_lng: float = 0
    center_lat: float = 0
    cover_image_url: str = ""
    images: List[str] = Field(default_factory=list)
    village_type: str = "village"
    sort_order: int = Field(default=0, ge=0)
    development_stage: str = "pilot"
    verification_level: str = "seed"


class VillageUpdate(BaseModel):
    name: Optional[str] = None
    province: Optional[str] = None
    city: Optional[str] = None
    district: Optional[str] = None
    town: Optional[str] = None
    description: Optional[str] = None
    center_lng: Optional[float] = None
    center_lat: Optional[float] = None
    cover_image_url: Optional[str] = None
    images: Optional[List[str]] = None
    village_type: Optional[str] = None
    sort_order: Optional[int] = Field(default=None, ge=0)
    development_stage: Optional[str] = None
    verification_level: Optional[str] = None


class ResourceCreate(BaseModel):
    village_id: int
    name: str
    resource_type: str = "culture"
    address: str = ""
    description: str = ""
    cover_image_url: str = ""
    images: List[str] = Field(default_factory=list)
    longitude: float = 0
    latitude: float = 0
    merchant_ids: List[int] = Field(default_factory=list)
    open_time: str = ""
    open_time_json: Dict[str, Any] = Field(default_factory=dict)
    estimated_cost: float = 0
    duration_minutes: int = 45
    verification_status: str = "pending"


class ResourceUpdate(BaseModel):
    village_id: Optional[int] = None
    name: Optional[str] = None
    resource_type: Optional[str] = None
    address: Optional[str] = None
    description: Optional[str] = None
    cover_image_url: Optional[str] = None
    images: Optional[List[str]] = None
    longitude: Optional[float] = None
    latitude: Optional[float] = None
    merchant_ids: Optional[List[int]] = None
    open_time: Optional[str] = None
    open_time_json: Optional[Dict[str, Any]] = None
    estimated_cost: Optional[float] = None
    duration_minutes: Optional[int] = None
    verification_status: Optional[str] = None
    is_active: Optional[bool] = None


class SystemSettingUpdate(BaseModel):
    values: Dict[str, str] = Field(default_factory=dict)


class MerchantMemberUpdate(BaseModel):
    merchant_ids: List[int] = Field(default_factory=list)


class AvailabilityOut(BaseModel):
    resource_id: int
    status: str = "requires_confirmation"
    capacity: int = 0
    remaining: int = 0
    note: str = ""


class AvailabilityUpdate(BaseModel):
    status: str
    capacity: int = 0
    remaining: int = 0
    note: str = ""


class ActivitySlotOut(BaseModel):
    id: int
    resource_id: int
    slot_date: str = ""
    start_time: str = ""
    end_time: str = ""
    capacity: int = 0
    remaining: int = 0
    status: str = "open"
    note: str = ""

    model_config = {"from_attributes": True}


class ActivitySlotUpsert(BaseModel):
    slot_date: str
    start_time: str = ""
    end_time: str = ""
    capacity: int = 0
    remaining: int = 0
    status: str = "open"
    note: str = ""


class LoginRequest(BaseModel):
    username: str
    password: str


class RegisterRequest(BaseModel):
    username: str
    password: str
    name: str = ""


class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    role: str
    roles: List[str] = Field(default_factory=list)
    permissions: List[str] = Field(default_factory=list)
    name: str
    username: str
    avatar_url: str = ""
    user_id: Optional[int] = None
    merchant_id: Optional[int] = None
    merchant_ids: List[int] = Field(default_factory=list)


class SessionOut(BaseModel):
    id: int
    title: str
    village_id: Optional[int] = None
    guest_id: Optional[str] = None
    updated_at: Any = None
    deleted_at: Any = None

    model_config = {"from_attributes": True}


class SessionRename(BaseModel):
    title: str


class ItineraryItemUpdate(BaseModel):
    id: Optional[int] = None
    day: int = 1
    order_no: int = 1
    place_name: str
    region: str = ""
    arrival_time: str = ""
    duration_minutes: int = 45
    estimated_cost: float = 0
    reason: str = ""
    reservation_status: str = "not_required"
    point_type: str = "景点"
    include_in_route: bool = True
    longitude: float = 0
    latitude: float = 0
    province: str = ""
    city: str = ""
    district: str = ""
    town: str = ""
    address_query: str = ""
    images: List[str] = Field(default_factory=list)
    show_in_community: bool = True


class ItineraryUpdate(BaseModel):
    title: Optional[str] = None
    items: Optional[List[ItineraryItemUpdate]] = None
    days: Optional[int] = None
    budget: Optional[float] = None
    cover_image_url: Optional[str] = None


class ItineraryItemResolveRequest(BaseModel):
    address: str
    province: str = ""
    city: str = ""
    district: str = ""
    town: str = ""


class ProfileOverview(BaseModel):
    guest_id: str
    session_count: int
    itinerary_count: int
    recent_sessions: List[SessionOut] = Field(default_factory=list)
    recent_itineraries: List[ItineraryOut] = Field(default_factory=list)



class MenuCreate(BaseModel):
    parent_id: Optional[int] = None
    name: str
    menu_type: str = "page"  # dir / page / button
    icon: str = ""
    path: str = ""
    permission_code: str = ""
    order_no: int = 0
    visible: bool = True
    status: str = "active"


class MenuUpdate(BaseModel):
    parent_id: Optional[int] = None
    name: Optional[str] = None
    menu_type: Optional[str] = None
    icon: Optional[str] = None
    path: Optional[str] = None
    permission_code: Optional[str] = None
    order_no: Optional[int] = None
    visible: Optional[bool] = None
    status: Optional[str] = None


class RoleCreate(BaseModel):
    code: str
    name: str
    description: str = ""


class RoleUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    status: Optional[str] = None


class RoleMenuUpdate(BaseModel):
    menu_ids: List[int] = Field(default_factory=list)
    permission_ids: List[int] = Field(default_factory=list)
